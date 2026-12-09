import { createHash } from 'crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as cdk from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { PROD_STACK_NAME, RaePortfolioStack } from '../lib/rae-portfolio-stack';
import { parseSshAllowedCidrs } from '../lib/ssh-allowed-cidrs';

interface CacheBehavior {
  PathPattern: string;
  CachePolicyId: unknown;
  OriginRequestPolicyId?: unknown;
  ResponseHeadersPolicyId?: unknown;
  ForwardedValues?: unknown;
  AllowedMethods?: string[];
  CachedMethods?: string[];
  Compress?: boolean;
}

interface WordPressDistribution {
  Properties: {
    DistributionConfig: {
      Comment?: string;
      CustomErrorResponses?: Array<Record<string, unknown>>;
      DefaultCacheBehavior: Omit<CacheBehavior, 'PathPattern'>;
      CacheBehaviors: CacheBehavior[];
    };
  };
}

interface CachePolicyConfig {
  Name: string;
  MinTTL: number;
  DefaultTTL: number;
  MaxTTL: number;
  ParametersInCacheKeyAndForwardedToOrigin: {
    QueryStringsConfig: unknown;
    HeadersConfig: unknown;
    CookiesConfig: unknown;
    EnableAcceptEncodingGzip: boolean;
    EnableAcceptEncodingBrotli: boolean;
  };
}

interface CorsPolicyConfig {
  Name: string;
  CorsConfig: {
    OriginOverride: boolean;
    AccessControlAllowCredentials: boolean;
    AccessControlAllowOrigins: { Items: string[] };
    AccessControlAllowHeaders: { Items: string[] };
    AccessControlExposeHeaders?: { Items: string[] };
  };
}

/**
 * The WordPress distribution's behaviour for path `/` (the public REST API,
 * called as `/?rest_route=...`) with the cache policy and CORS policy it
 * refers to, resolved from the template.
 */
function apiBehavior(template: Template) {
  const distributions = Object.values(
    template.findResources('AWS::CloudFront::Distribution')
  ) as WordPressDistribution[];
  const distribution = distributions.find(d =>
    d.Properties.DistributionConfig.Comment?.startsWith('WordPress')
  )!;
  const behavior = distribution.Properties.DistributionConfig.CacheBehaviors.find(
    b => b.PathPattern === '/'
  )!;
  expect(behavior).toBeDefined();
  const resources = template.toJSON().Resources as Record<
    string,
    { Properties: { CachePolicyConfig: CachePolicyConfig; ResponseHeadersPolicyConfig: CorsPolicyConfig } }
  >;
  const cachePolicy =
    resources[(behavior.CachePolicyId as { Ref: string }).Ref].Properties.CachePolicyConfig;
  const corsPolicy =
    resources[(behavior.ResponseHeadersPolicyId as { Ref: string }).Ref].Properties
      .ResponseHeadersPolicyConfig;
  return { distribution, behavior, cachePolicy, corsPolicy };
}

describe('RaePortfolioStack (dev with cert)', () => {
  let template: Template;

  beforeAll(() => {
    const app = new cdk.App();
    const stack = new RaePortfolioStack(app, 'RaePortfolioDev', {
      env: { account: '233416806179', region: 'us-east-1' },
      envName: 'dev',
      domainName: 'rae-dev.com',
      certificateArn:
        'arn:aws:acm:us-east-1:233416806179:certificate/da62c8c8-1aa9-4e36-8995-735e93c827f6',
      // Mirrors bin/infrastructure.ts: dev is pinned to the legacy Bitnami blueprint.
      wordpressBlueprintId: 'wordpress',
    });
    template = Template.fromStack(stack);
  });

  test('S3 website bucket blocks all public access and is versioned + encrypted', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
      VersioningConfiguration: { Status: 'Enabled' },
      BucketEncryption: Match.objectLike({
        ServerSideEncryptionConfiguration: Match.arrayWith([
          Match.objectLike({
            ServerSideEncryptionByDefault: {
              SSEAlgorithm: 'AES256',
            },
          }),
        ]),
      }),
    });
  });

  test('exactly three CloudFront distributions are created (frontend + WordPress + media)', () => {
    template.resourceCountIs('AWS::CloudFront::Distribution', 3);
  });

  test('every CloudFront distribution redirects HTTP traffic to HTTPS', () => {
    const distributions = template.findResources('AWS::CloudFront::Distribution');
    const ids = Object.keys(distributions);
    expect(ids).toHaveLength(3);
    for (const id of ids) {
      expect(
        distributions[id].Properties.DistributionConfig.DefaultCacheBehavior
          .ViewerProtocolPolicy,
      ).toBe('redirect-to-https');
    }
  });

  test('Lightsail WordPress instance + static IP are provisioned', () => {
    template.resourceCountIs('AWS::Lightsail::Instance', 1);
    template.resourceCountIs('AWS::Lightsail::StaticIp', 1);
    template.hasResourceProperties('AWS::Lightsail::Instance', {
      InstanceName: 'rae-portfolio-wp-dev',
      BlueprintId: 'wordpress',
    });
    template.hasResourceProperties('AWS::Lightsail::StaticIp', {
      StaticIpName: 'rae-portfolio-wp-ip-dev',
    });
  });

  test('Route 53 alias records are created for both frontend and API domains', () => {
    template.hasResourceProperties('AWS::Route53::RecordSet', {
      Name: 'dev.rae-dev.com.',
      Type: 'A',
    });
    template.hasResourceProperties('AWS::Route53::RecordSet', {
      Name: 'api-dev.rae-dev.com.',
      Type: 'A',
    });
  });

  test('WordPress distribution caches static assets at the edge but not dynamic pages', () => {
    const dists = Object.values(template.findResources('AWS::CloudFront::Distribution')) as Array<{
      Properties: {
        DistributionConfig: {
          Comment?: string;
          DefaultCacheBehavior: { CachePolicyId: unknown };
          CacheBehaviors?: Array<{ PathPattern: string }>;
        };
      };
    }>;
    const wp = dists.find(d => d.Properties.DistributionConfig.Comment?.startsWith('WordPress'))!;
    // Default (API/admin pages): AWS managed CachingDisabled.
    expect(wp.Properties.DistributionConfig.DefaultCacheBehavior.CachePolicyId).toBe(
      '4135ea2d-6df8-44a3-9df3-4b5a84be39ad'
    );
    const patterns = (wp.Properties.DistributionConfig.CacheBehaviors ?? []).map(b => b.PathPattern);
    expect(patterns).toEqual(
      expect.arrayContaining(['/wp-includes/*', '/wp-admin/css/*', '/wp-admin/js/*', '/wp-content/*'])
    );
    template.hasResourceProperties('AWS::CloudFront::CachePolicy', {
      CachePolicyConfig: Match.objectLike({
        Name: 'rae-portfolio-wp-static-dev',
        ParametersInCacheKeyAndForwardedToOrigin: Match.objectLike({
          QueryStringsConfig: { QueryStringBehavior: 'all' },
        }),
      }),
    });
  });

  test('a custom CORS response-headers policy is attached to the WordPress distribution', () => {
    // Two CORS policies (wp-admin and static files, the public API at `/`)
    // plus the frontend's security headers policy.
    template.resourceCountIs('AWS::CloudFront::ResponseHeadersPolicy', 3);
    template.hasResourceProperties('AWS::CloudFront::ResponseHeadersPolicy', {
      ResponseHeadersPolicyConfig: Match.objectLike({
        Name: 'rae-portfolio-cors-policy-dev',
        CorsConfig: Match.objectLike({
          AccessControlAllowCredentials: true,
          AccessControlAllowOrigins: {
            Items: Match.arrayWith([
              'http://localhost:5173',
              'https://dev.rae-dev.com',
            ]),
          },
        }),
      }),
    });
  });

  describe('frontend app routes and the 404 status (lib/app-routes.ts)', () => {
    const frontendDistribution = () =>
      (Object.values(template.findResources('AWS::CloudFront::Distribution')) as WordPressDistribution[]).find(
        d => d.Properties.DistributionConfig.Comment?.startsWith('Frontend')
      )!;

    test('a viewer-request CloudFront Function (js-2.0) holds the route rewrite', () => {
      template.resourceCountIs('AWS::CloudFront::Function', 1);
      template.hasResourceProperties('AWS::CloudFront::Function', {
        FunctionConfig: { Runtime: 'cloudfront-js-2.0' },
        FunctionCode: Match.stringLikeRegexp("request\\.uri = '/index\\.html'"),
      });
    });

    test('it is attached to the frontend default behaviour only, as the one viewer-request function', () => {
      const config = frontendDistribution().Properties.DistributionConfig as unknown as {
        DefaultCacheBehavior: { FunctionAssociations?: Array<{ EventType: string }> };
        CacheBehaviors?: Array<{ FunctionAssociations?: unknown }>;
      };
      expect(config.DefaultCacheBehavior.FunctionAssociations).toEqual([
        { EventType: 'viewer-request', FunctionARN: expect.anything() },
      ]);
      expect((config.CacheBehaviors ?? []).some(b => b.FunctionAssociations)).toBe(false);
      // The WordPress distribution must not get it.
      const wordpress = (
        Object.values(template.findResources('AWS::CloudFront::Distribution')) as WordPressDistribution[]
      ).find(d => d.Properties.DistributionConfig.Comment?.startsWith('WordPress'))!;
      expect(JSON.stringify(wordpress)).not.toContain('FunctionAssociations');
    });

    test('unmatched URLs get the app shell with status 404 (S3 403 and 404), kept 60 s', () => {
      const responses = frontendDistribution().Properties.DistributionConfig.CustomErrorResponses!;
      expect(responses).toHaveLength(2);
      for (const code of [403, 404]) {
        expect(responses).toContainEqual({
          ErrorCode: code,
          ResponseCode: 404,
          ResponsePagePath: '/index.html',
          ErrorCachingMinTTL: 60,
        });
      }
    });
  });

  describe('public REST API behaviour at `/` (documentation/archive/api_caching_plan.md)', () => {
    const api = () => apiBehavior(template);

    test('the WordPress distribution sends `/` (every /?rest_route= call) through the API cache policy', () => {
      const { behavior, cachePolicy } = api();
      expect(cachePolicy.Name).toBe('rae-portfolio-wp-api-dev');
      expect(behavior.Compress).toBe(true);
      // The reCAPTCHA verify call is a POST; only GET and HEAD may be cached.
      expect(behavior.AllowedMethods).toEqual(expect.arrayContaining(['GET', 'HEAD', 'OPTIONS', 'POST']));
      expect([...behavior.CachedMethods!].sort()).toEqual(['GET', 'HEAD']);
    });

    test('the cache key is the whole query string and nothing else, with gzip and Brotli on', () => {
      const key = api().cachePolicy.ParametersInCacheKeyAndForwardedToOrigin;
      expect(key).toEqual({
        QueryStringsConfig: { QueryStringBehavior: 'all' },
        HeadersConfig: { HeaderBehavior: 'none' },
        CookiesConfig: { CookieBehavior: 'none' },
        EnableAcceptEncodingGzip: true,
        EnableAcceptEncodingBrotli: true,
      });
    });

    test('Stage B: responses are kept at the edge for 3 minutes, and never longer', () => {
      const { cachePolicy } = api();
      expect(cachePolicy.MinTTL).toBe(0);
      expect(cachePolicy.DefaultTTL).toBe(180);
      // The maximum caps the endpoints that send `Cache-Control: max-age=300`.
      expect(cachePolicy.MaxTTL).toBe(180);
    });

    test('Stage B: a 404 is kept for 10 s only and the response is not rewritten', () => {
      const { distribution } = api();
      expect(distribution.Properties.DistributionConfig.CustomErrorResponses).toEqual([
        { ErrorCode: 404, ErrorCachingMinTTL: 10 },
      ]);
    });

    // The safety argument for caching: WordPress never sees a login on this
    // path, so it can only answer as an anonymous visitor. An origin request
    // policy is the only other way a cookie or credential header could reach
    // WordPress, so the behaviour must not have one (nor the legacy
    // ForwardedValues block).
    test('no cookies or credential headers are forwarded to WordPress', () => {
      const { behavior, cachePolicy } = api();
      expect(behavior.OriginRequestPolicyId).toBeUndefined();
      expect(behavior.ForwardedValues).toBeUndefined();
      const key = cachePolicy.ParametersInCacheKeyAndForwardedToOrigin;
      expect(key.CookiesConfig).toEqual({ CookieBehavior: 'none' });
      expect(key.HeadersConfig).toEqual({ HeaderBehavior: 'none' });
    });

    test('CloudFront, not WordPress, decides CORS, for exactly the expected origins and without credentials', () => {
      const cors = api().corsPolicy.CorsConfig;
      expect(api().corsPolicy.Name).toBe('rae-portfolio-api-cors-policy-dev');
      expect(cors.OriginOverride).toBe(true);
      expect(cors.AccessControlAllowCredentials).toBe(false);
      expect([...cors.AccessControlAllowOrigins.Items].sort()).toEqual([
        'http://localhost:5173',
        'https://dev.rae-dev.com',
        'https://rae-dev.com',
      ]);
      const allowedHeaders = cors.AccessControlAllowHeaders.Items.map(h => h.toLowerCase());
      expect(allowedHeaders).toEqual(['content-type']);
      // The frontend reads these to page through lists.
      expect(cors.AccessControlExposeHeaders?.Items).toEqual(
        expect.arrayContaining(['X-WP-Total', 'X-WP-TotalPages'])
      );
    });

    test('every other WordPress behaviour is unchanged', () => {
      const { distribution } = api();
      const config = distribution.Properties.DistributionConfig;
      // Default (wp-admin, wp-login, /wp-json/): AWS managed CachingDisabled + AllViewer.
      expect(config.DefaultCacheBehavior.CachePolicyId).toBe('4135ea2d-6df8-44a3-9df3-4b5a84be39ad');
      expect(config.DefaultCacheBehavior.OriginRequestPolicyId).toBe('216adef6-5c7f-47e4-b989-5492eafa07d3');
      expect(config.CacheBehaviors.map(b => b.PathPattern).sort()).toEqual([
        '/',
        '/wp-admin/css/*',
        '/wp-admin/images/*',
        '/wp-admin/js/*',
        '/wp-content/*',
        '/wp-includes/*',
      ]);
      // Only `/` uses the API policies.
      const apiPolicyUsers = config.CacheBehaviors.filter(
        b => JSON.stringify(b.CachePolicyId) === JSON.stringify(api().behavior.CachePolicyId)
      );
      expect(apiPolicyUsers.map(b => b.PathPattern)).toEqual(['/']);
    });
  });

  test('Lambda automation functions exist for static-IP attachment and WordPress config', () => {
    // Stack creates these app-level lambdas plus CDK custom-resource framework
    // lambdas (deployment, log retention, etc.). Counting >= 2 keeps the
    // assertion resilient to incidental CDK-internal lambda count changes.
    const fns = template.findResources('AWS::Lambda::Function');
    const names = Object.keys(fns);
    expect(names.length).toBeGreaterThanOrEqual(2);
  });

  test('frontend distribution sends security headers', () => {
    template.hasResourceProperties('AWS::CloudFront::ResponseHeadersPolicy', {
      ResponseHeadersPolicyConfig: {
        Name: 'rae-portfolio-frontend-security-dev',
        SecurityHeadersConfig: {
          StrictTransportSecurity: {
            AccessControlMaxAgeSec: 31536000,
            IncludeSubdomains: false,
            Override: true,
          },
          ContentTypeOptions: { Override: true },
          FrameOptions: { FrameOption: 'DENY', Override: true },
          ReferrerPolicy: { ReferrerPolicy: 'strict-origin-when-cross-origin', Override: true },
          ContentSecurityPolicy: {
            ContentSecurityPolicy: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
            Override: true,
          },
        },
        CustomHeadersConfig: {
          Items: [{
            Header: 'Permissions-Policy',
            Value: 'camera=(), microphone=(), geolocation=()',
            Override: true,
          }],
        },
      },
    });

    // ...and the frontend distribution's default behaviour uses it.
    const resources = template.toJSON().Resources as Record<string, {
      Type: string;
      Properties: {
        ResponseHeadersPolicyConfig?: { Name: string };
        DistributionConfig?: {
          Comment?: string;
          DefaultCacheBehavior: { ResponseHeadersPolicyId?: { Ref: string } };
        };
      };
    }>;
    const policyId = Object.keys(resources).find(
      id => resources[id].Properties.ResponseHeadersPolicyConfig?.Name === 'rae-portfolio-frontend-security-dev'
    );
    const frontend = Object.values(resources).find(
      r => r.Type === 'AWS::CloudFront::Distribution' &&
        r.Properties.DistributionConfig?.Comment?.startsWith('Frontend')
    )!;
    expect(policyId).toBeDefined();
    expect(frontend.Properties.DistributionConfig!.DefaultCacheBehavior.ResponseHeadersPolicyId)
      .toEqual({ Ref: policyId });
  });

  test('exposes expected stack outputs', () => {
    template.hasOutput('WebsiteBucketName', {});
    template.hasOutput('FrontendDistributionId', {});
    template.hasOutput('WordPressDistributionId', {});
    template.hasOutput('WordPressPublicIP', {});
    template.hasOutput('WordPressAPIURL', {});
    template.hasOutput('GithubDeployRoleArn', {});
  });

  test('creates a GitHub OIDC provider scoped to actions.githubusercontent.com', () => {
    template.resourceCountIs('Custom::AWSCDKOpenIdConnectProvider', 1);
  });

  test('GitHub deploy role trust is scoped to the dev environment for this repo', () => {
    template.hasResourceProperties('AWS::IAM::Role', {
      RoleName: 'github-deploy-dev',
      AssumeRolePolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: 'sts:AssumeRoleWithWebIdentity',
            Effect: 'Allow',
            Condition: Match.objectLike({
              StringEquals: Match.objectLike({
                'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
                'token.actions.githubusercontent.com:sub':
                  'repo:rae004/rae-dev-portfolio-2026:environment:dev',
              }),
            }),
          }),
        ]),
      }),
    });
  });

  test('GitHub deploy role can invalidate the frontend distribution and only the frontend distribution', () => {
    // The deploy role's inline policy should target a specific Frontend
    // distribution ARN — never `*` and never the WordPress distribution.
    const policies = template.findResources('AWS::IAM::Policy');
    const deployPolicies = Object.entries(policies).filter(([, p]) =>
      JSON.stringify(p.Properties.Roles ?? []).includes('GithubDeployRole'),
    );
    expect(deployPolicies).toHaveLength(1);

    const statements: Array<{
      Action?: string | string[];
      Resource?: unknown;
    }> = deployPolicies[0][1].Properties.PolicyDocument.Statement;
    const invalidationStatements = statements.filter(stmt => {
      const actions = Array.isArray(stmt.Action) ? stmt.Action : [stmt.Action];
      return actions.includes('cloudfront:CreateInvalidation');
    });

    expect(invalidationStatements).toHaveLength(1);
    const resourceJson = JSON.stringify(invalidationStatements[0].Resource);
    expect(resourceJson).toContain('FrontendDistribution');
    expect(resourceJson).not.toContain('WordPressDistribution');
    expect(invalidationStatements[0].Resource).not.toBe('*');
  });

  test('contact-form: creates only the recipients SSM parameter (recaptcha lives in WP admin)', () => {
    template.hasResourceProperties('AWS::SSM::Parameter', {
      Name: '/rae-portfolio/dev/contact/recipients',
      Type: 'StringList',
      Value: 'rae004dev@gmail.com',
    });
    // No SSM parameter for the reCAPTCHA secret — WP admin is the source of truth.
    const params = template.findResources('AWS::SSM::Parameter');
    const names = Object.values(params).map(p => p.Properties.Name);
    expect(names).not.toContain('/rae-portfolio/dev/contact/recaptcha-secret');
  });

  test('contact-form: Lambda env vars point at WP for verification + the recipients param', () => {
    // RECIPIENTS_PARAM resolves to a CFN Ref at synth — assert presence only.
    template.hasResourceProperties('AWS::Lambda::Function', {
      Runtime: 'nodejs22.x',
      Handler: 'index.handler',
      Environment: Match.objectLike({
        Variables: Match.objectLike({
          FROM_ADDRESS: 'no-reply@rae-dev.com',
          WP_API_BASE: 'https://api-dev.rae-dev.com',
          RECIPIENTS_PARAM: Match.anyValue(),
        }),
      }),
    });
  });

  test('contact-form: SES send permission is scoped to identities in this account, not global *', () => {
    const policies = template.findResources('AWS::IAM::Policy');
    const sesStatements = Object.values(policies).flatMap(p => {
      const stmts = p.Properties.PolicyDocument.Statement as Array<{ Action: string | string[]; Resource: unknown }>;
      return stmts.filter(s => {
        const actions = Array.isArray(s.Action) ? s.Action : [s.Action];
        return actions.includes('ses:SendEmail');
      });
    });

    expect(sesStatements.length).toBeGreaterThan(0);
    const resourceJson = JSON.stringify(sesStatements[0].Resource);
    // Scoped to our account's identities — sandbox mode requires permission
    // on both sender AND recipient identities; out of sandbox can tighten.
    expect(resourceJson).toContain('233416806179:identity/');
    expect(sesStatements[0].Resource).not.toBe('*');
  });

  test('contact-form: HTTP API exposes a POST /contact route with CORS for the dev domain', () => {
    template.hasResourceProperties('AWS::ApiGatewayV2::Api', {
      ProtocolType: 'HTTP',
      CorsConfiguration: Match.objectLike({
        AllowMethods: Match.arrayWith(['POST']),
        AllowOrigins: Match.arrayWith(['https://dev.rae-dev.com']),
      }),
    });
    template.hasResourceProperties('AWS::ApiGatewayV2::Route', {
      RouteKey: 'POST /contact',
    });
  });

  test('contact-form: Lambda has reserved concurrency cap to bound abuse cost', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      Handler: 'index.handler',
      ReservedConcurrentExecutions: 5,
    });
  });

  test('contact-form: API stage has per-route throttling', () => {
    template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      StageName: '$default',
      DefaultRouteSettings: Match.objectLike({
        ThrottlingRateLimit: 5,
        ThrottlingBurstLimit: 10,
      }),
    });
  });

  test('media library: dedicated private S3 bucket exists and blocks public access', () => {
    // BucketName resolves to Fn::Join with AWS::AccountId at synth, so we
    // find by name pattern in the serialized Properties instead of literal.
    const buckets = template.findResources('AWS::S3::Bucket');
    const mediaBucket = Object.values(buckets).find(b =>
      JSON.stringify(b.Properties.BucketName).includes('rae-portfolio-media-dev'),
    );
    expect(mediaBucket).toBeDefined();
    expect(mediaBucket!.Properties.PublicAccessBlockConfiguration).toEqual({
      BlockPublicAcls: true,
      BlockPublicPolicy: true,
      IgnorePublicAcls: true,
      RestrictPublicBuckets: true,
    });
  });

  test('media library: dedicated CloudFront distribution exists with HTTPS-only viewer policy', () => {
    const distributions = template.findResources('AWS::CloudFront::Distribution');
    const mediaDist = Object.values(distributions).find(d =>
      String(d.Properties.DistributionConfig.Comment ?? '').includes('Media library CDN'),
    );
    expect(mediaDist).toBeDefined();
    expect(mediaDist!.Properties.DistributionConfig.DefaultCacheBehavior.ViewerProtocolPolicy).toBe(
      'redirect-to-https',
    );
    // Custom domain wired via Aliases
    expect(mediaDist!.Properties.DistributionConfig.Aliases).toContain('media-dev.rae-dev.com');
  });

  test('media library: Route 53 alias for media-dev.rae-dev.com', () => {
    template.hasResourceProperties('AWS::Route53::RecordSet', {
      Name: 'media-dev.rae-dev.com.',
      Type: 'A',
    });
  });

  test('purge on save: an IAM user that can only invalidate the WordPress distribution', () => {
    template.hasResourceProperties('AWS::IAM::User', { UserName: 'rae-portfolio-cache-purger-dev' });
    const policies = Object.values(template.findResources('AWS::IAM::Policy')).filter(p =>
      JSON.stringify(p.Properties.Users ?? []).includes('CachePurgerUser'),
    );
    expect(policies).toHaveLength(1);
    const statements = policies[0].Properties.PolicyDocument.Statement;
    expect(statements).toHaveLength(1);
    expect(statements[0].Action).toBe('cloudfront:CreateInvalidation');
    expect(JSON.stringify(statements[0].Resource)).toContain('WordPressDistribution');
  });

  test('media library: dedicated IAM user for the WP Offload plugin, with no inline access key', () => {
    template.hasResourceProperties('AWS::IAM::User', {
      UserName: 'rae-portfolio-media-uploader-dev',
    });
    // Access keys must be created out-of-band — never inline in CFN.
    const accessKeys = template.findResources('AWS::IAM::AccessKey');
    expect(Object.keys(accessKeys)).toHaveLength(0);
  });

  test('media library: uploader IAM permissions scoped to the media bucket only', () => {
    const policies = template.findResources('AWS::IAM::Policy');
    const uploaderPolicies = Object.values(policies).filter(p => {
      const refs = JSON.stringify(p.Properties.Users ?? []);
      return refs.includes('MediaUploaderUser');
    });
    expect(uploaderPolicies.length).toBeGreaterThan(0);

    const allStatements = uploaderPolicies.flatMap(
      p => p.Properties.PolicyDocument.Statement as Array<{ Action: string | string[]; Resource: unknown }>,
    );
    // WP Offload Media must be able to read the bucket's ACL/public-access
    // state, otherwise it sends ACLs the bucket rejects.
    const allActions = allStatements.flatMap(s => (Array.isArray(s.Action) ? s.Action : [s.Action]));
    expect(allActions).toEqual(
      expect.arrayContaining(['s3:GetBucketPublicAccessBlock', 's3:GetBucketOwnershipControls']),
    );

    // Every action listed must be S3, and every resource ARN must include the media bucket.
    for (const stmt of allStatements) {
      const actions = Array.isArray(stmt.Action) ? stmt.Action : [stmt.Action];
      for (const action of actions) expect(action).toMatch(/^s3:/);
      const resourceJson = JSON.stringify(stmt.Resource);
      expect(resourceJson).toContain('MediaBucket');
      expect(stmt.Resource).not.toBe('*');
    }
  });

  test('media library: uploader gets exactly the intended actions and no ACL permission', () => {
    const policies = Object.values(template.findResources('AWS::IAM::Policy')).filter(p =>
      JSON.stringify(p.Properties.Users ?? []).includes('MediaUploaderUser'),
    );
    const statements = policies.flatMap(
      p => p.Properties.PolicyDocument.Statement as Array<{ Action: string | string[] }>,
    );
    const actions = statements.flatMap(s => (Array.isArray(s.Action) ? s.Action : [s.Action])).sort();
    expect(actions).toEqual(
      [
        's3:DeleteObject',
        's3:GetBucketLocation',
        's3:GetBucketOwnershipControls',
        's3:GetBucketPublicAccessBlock',
        's3:GetObject',
        's3:ListBucket',
        's3:PutObject',
      ].sort(),
    );
    expect(actions).not.toContain('s3:PutObjectAcl');
  });

  // ---------- WordPress theme deploys ----------

  type Statement = {
    Sid?: string;
    Effect: string;
    Action: string | string[];
    Resource: unknown;
    Condition?: Record<string, Record<string, unknown>>;
  };
  const actionsOf = (stmt: Statement) => (Array.isArray(stmt.Action) ? stmt.Action : [stmt.Action]);
  const statementsFor = (attachedTo: 'Roles' | 'Users', logicalIdPart: string): Statement[] =>
    Object.values(template.findResources('AWS::IAM::Policy'))
      .filter(p => JSON.stringify(p.Properties[attachedTo] ?? []).includes(logicalIdPart))
      .flatMap(p => p.Properties.PolicyDocument.Statement as Statement[]);

  const configDocument = () =>
    Object.values(template.findResources('AWS::SSM::Document')).find(
      d => d.Properties.Name === 'rae-portfolio-configure-instance-dev',
    )!;

  test('theme deploy: artifacts bucket is private, TLS-only and expires old builds', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      BucketName: Match.objectLike({
        'Fn::Join': Match.arrayWith([
          Match.arrayWith(['rae-portfolio-theme-artifacts-dev-']),
        ]),
      }),
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
      LifecycleConfiguration: {
        Rules: [Match.objectLike({ ExpirationInDays: 30, Status: 'Enabled' })],
      },
    });

    // enforceSSL adds a bucket policy that denies plain-HTTP requests.
    const bucketPolicies = Object.values(template.findResources('AWS::S3::BucketPolicy')).filter(p =>
      JSON.stringify(p.Properties.Bucket).includes('ThemeArtifactsBucket'),
    );
    expect(JSON.stringify(bucketPolicies)).toContain('aws:SecureTransport');
  });

  test('theme deploy: instance role is assumable only by SSM in this account', () => {
    template.hasResourceProperties('AWS::IAM::Role', {
      RoleName: 'rae-portfolio-wp-ssm-dev',
      AssumeRolePolicyDocument: {
        Statement: [
          Match.objectLike({
            Effect: 'Allow',
            Action: 'sts:AssumeRole',
            Principal: { Service: 'ssm.amazonaws.com' },
            Condition: { StringEquals: { 'aws:SourceAccount': '233416806179' } },
          }),
        ],
      },
    });
  });

  test('theme deploy: instance role can only read theme tarballs and its own origin-verify secret', () => {
    const statements = statementsFor('Roles', 'WordPressSsmInstanceRole');
    expect(statements).toHaveLength(2);

    const stmt = statements.find(s => actionsOf(s).includes('s3:GetObject'))!;
    expect(actionsOf(stmt)).toEqual(['s3:GetObject']);
    const resource = JSON.stringify(stmt.Resource);
    expect(resource).toContain('ThemeArtifactsBucket');
    expect(resource).toContain('/theme/*');
    expect(stmt.Resource).not.toBe('*');
  });

  test('instance config: instance role can read exactly this environment\'s origin-verify parameter', () => {
    const statements = statementsFor('Roles', 'WordPressSsmInstanceRole');
    const read = statements.filter(s => actionsOf(s).includes('ssm:GetParameter'));
    expect(read).toHaveLength(1);
    expect(actionsOf(read[0])).toEqual(['ssm:GetParameter']);
    expect(read[0].Effect).toBe('Allow');
    expect(read[0].Resource).toBe(
      'arn:aws:ssm:us-east-1:233416806179:parameter/rae-portfolio/dev/origin-verify-secret',
    );
  });

  test('theme deploy: no SSM activation is created in the template (its code is a secret)', () => {
    expect(Object.keys(template.findResources('AWS::SSM::Activation'))).toHaveLength(0);
  });

  test('theme deploy: document keeps a stable name and validates every parameter', () => {
    const documents = template.findResources('AWS::SSM::Document');
    expect(Object.keys(documents)).toHaveLength(2);

    const props = Object.values(documents).find(d => d.Properties.Name === 'rae-portfolio-deploy-theme-dev')!.Properties;
    expect(props.Name).toBe('rae-portfolio-deploy-theme-dev');
    expect(props.DocumentType).toBe('Command');
    // A script change publishes a new version instead of replacing the document.
    expect(props.UpdateMethod).toBe('NewVersion');

    // SSM substitutes parameters into the shell text, so each one must be
    // constrained to a safe character set.
    const parameters = props.Content.parameters as Record<
      string,
      { allowedPattern?: string; allowedValues?: string[] }
    >;
    expect(Object.keys(parameters).sort()).toEqual([
      'ArtifactKey',
      'BuildId',
      'Force',
      'Sha256',
      'Version',
    ]);
    for (const [name, parameter] of Object.entries(parameters)) {
      const constrained = Boolean(parameter.allowedPattern) || Boolean(parameter.allowedValues);
      expect({ name, constrained }).toEqual({ name, constrained: true });
      if (parameter.allowedPattern) {
        expect(parameter.allowedPattern.startsWith('^')).toBe(true);
        expect(parameter.allowedPattern.endsWith('$')).toBe(true);
      }
    }

    const hostile = ['x"; rm -rf / #', '$(id)', '`id`', 'a b', "a'b", 'a\nb', '../etc/passwd'];
    for (const name of ['ArtifactKey', 'Sha256', 'Version', 'BuildId']) {
      const pattern = new RegExp(parameters[name].allowedPattern!);
      for (const value of hostile) {
        expect({ name, value, accepted: pattern.test(value) }).toEqual({ name, value, accepted: false });
      }
    }
    expect(new RegExp(parameters.ArtifactKey.allowedPattern!).test('theme/1.10.0-rc.42.abc1234.tar.gz')).toBe(true);
    expect(new RegExp(parameters.ArtifactKey.allowedPattern!).test('other/prefix.tar.gz')).toBe(false);
    expect(new RegExp(parameters.Version.allowedPattern!).test('1.10.0-rc.42.abc1234')).toBe(true);
  });

  test('theme deploy: document embeds the deploy script and pulls only from the artifacts bucket', () => {
    const props = Object.values(template.findResources('AWS::SSM::Document')).find(
      d => d.Properties.Name === 'rae-portfolio-deploy-theme-dev',
    )!.Properties;
    const step = props.Content.mainSteps[0];
    expect(step.action).toBe('aws:runShellScript');

    const commands = JSON.stringify(step.inputs.runCommand);
    // The script is carried by the document, not by the (PR-supplied) tarball.
    expect(commands).toContain('point_live_at');
    expect(commands).toContain('smoke_test');
    expect(commands).toContain('ThemeArtifactsBucket');
    expect(commands).toContain('--sha256');
    // Exactly one download, and no piping of remote content into a shell.
    expect(commands.match(/aws s3 cp/g)).toHaveLength(1);
    expect(commands).not.toMatch(/curl[^"]*\|\s*(ba)?sh/);
  });

  test('theme deploy: GitHub role can upload tarballs only under the theme prefix', () => {
    const upload = statementsFor('Roles', 'GithubDeployRole').filter(s => s.Sid === 'UploadThemeArtifacts');
    expect(upload).toHaveLength(1);
    expect(actionsOf(upload[0])).toEqual(['s3:PutObject']);
    expect(JSON.stringify(upload[0].Resource)).toContain('ThemeArtifactsBucket');
    expect(JSON.stringify(upload[0].Resource)).toContain('/theme/*');
  });

  test('theme deploy: GitHub role can run only the deploy document, only on this environment', () => {
    const sendCommand = statementsFor('Roles', 'GithubDeployRole').filter(s =>
      actionsOf(s).includes('ssm:SendCommand'),
    );
    expect(sendCommand).toHaveLength(3);

    const onDocument = sendCommand.find(s => s.Sid === 'RunThemeDeployDocument')!;
    const onInstances = sendCommand.find(s => s.Sid === 'OnThisEnvironmentsInstances')!;

    // One document, by exact name: not AWS-RunShellScript, not a wildcard.
    expect(onDocument.Resource).toBe(
      'arn:aws:ssm:us-east-1:233416806179:document/rae-portfolio-deploy-theme-dev',
    );

    // Managed instances only (no EC2), and only those tagged for this env.
    expect(onInstances.Resource).toBe('arn:aws:ssm:us-east-1:233416806179:managed-instance/*');
    expect(onInstances.Condition).toEqual({
      StringEquals: {
        'ssm:resourceTag/Project': 'RaePortfolio',
        'ssm:resourceTag/Environment': 'dev',
      },
    });

    for (const stmt of sendCommand) {
      expect(stmt.Effect).toBe('Allow');
      expect(JSON.stringify(stmt.Resource)).not.toContain('document/*');
      expect(JSON.stringify(stmt.Resource)).not.toContain('AWS-Run');
    }
  });

  test('theme deploy: GitHub role gets no other SSM or IAM powers', () => {
    const actions = statementsFor('Roles', 'GithubDeployRole').flatMap(actionsOf);
    const ssmActions = actions.filter(a => a.startsWith('ssm:')).sort();
    expect(ssmActions).toEqual([
      'ssm:GetCommandInvocation',
      'ssm:ListCommandInvocations',
      'ssm:SendCommand',
      'ssm:SendCommand',
      'ssm:SendCommand',
    ]);
    expect(actions.filter(a => a.startsWith('iam:'))).toEqual([]);
    expect(actions).not.toContain('ssm:*');
  });

  test('instance config: document keeps a stable name and validates every parameter', () => {
    const props = configDocument().Properties;
    expect(props.Name).toBe('rae-portfolio-configure-instance-dev');
    expect(props.DocumentType).toBe('Command');
    expect(props.UpdateMethod).toBe('NewVersion');
    expect(props.TargetType).toBe('/AWS::SSM::ManagedInstance');
    expect(props.Content.schemaVersion).toBe('2.2');

    const step = props.Content.mainSteps[0];
    expect(step.action).toBe('aws:runShellScript');
    expect(step.inputs.timeoutSeconds).toBe('900');

    const parameters = props.Content.parameters as Record<
      string,
      { allowedPattern?: string; allowedValues?: string[]; default?: string }
    >;
    expect(Object.keys(parameters).sort()).toEqual(['Commit', 'ExpectedSha256', 'Force']);
    expect(parameters.ExpectedSha256.allowedPattern).toBe('^[0-9a-f]{64}$');
    expect(parameters.ExpectedSha256.default).toBeUndefined();
    expect(parameters.Commit.allowedPattern).toBe('^[0-9a-f]{7,40}$');
    expect(parameters.Force.allowedValues).toEqual(['true', 'false']);
    expect(parameters.Force.default).toBe('false');

    const hostile = ['x"; rm -rf / #', '$(id)', '`id`', 'a b', "a'b", 'a\nb', '../etc/passwd'];
    for (const name of ['ExpectedSha256', 'Commit']) {
      const pattern = new RegExp(parameters[name].allowedPattern!);
      for (const value of hostile) {
        expect({ name, value, accepted: pattern.test(value) }).toEqual({ name, value, accepted: false });
      }
    }
  });

  test('instance config: document embeds the script and bakes in its SHA-256', () => {
    const scriptPath = path.join(__dirname, '..', '..', 'wordpress', 'scripts', 'configure-instance-remote.sh');
    const script = fs.readFileSync(scriptPath);
    const sha = createHash('sha256').update(script).digest('hex');

    const commands = (configDocument().Properties.Content.mainSteps[0].inputs.runCommand as string[]);
    expect(commands).toContain(`EMBEDDED_SHA256="${sha}"`);
    // The embedded lines rebuild the file byte for byte.
    const start = commands.findIndex(c => c.includes("<<'RAE_CONFIGURE_INSTANCE_SCRIPT_EOF'"));
    const end = commands.indexOf('RAE_CONFIGURE_INSTANCE_SCRIPT_EOF');
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const rebuilt = `${commands.slice(start + 1, end).join('\n')}\n`;
    expect(rebuilt).toBe(script.toString('utf8'));

    const text = commands.join('\n');
    expect(text).toContain('exit 3');
    expect(text).toContain('RAE_ENV="dev"');
    expect(text).toContain('AWS_REGION="us-east-1"');
    // The secret never appears in the document.
    expect(text).not.toMatch(/ORIGIN_VERIFY_SECRET=["']?[0-9a-f]{32}/);
    expect(text.match(/aws s3 cp/g)).toBeNull();
  });

  test('instance config: GitHub role may send exactly the theme and config documents', () => {
    const sendCommand = statementsFor('Roles', 'GithubDeployRole').filter(s =>
      actionsOf(s).includes('ssm:SendCommand'),
    );
    const onConfig = sendCommand.find(s => s.Sid === 'RunInstanceConfigDocument')!;
    expect(actionsOf(onConfig)).toEqual(['ssm:SendCommand']);
    expect(onConfig.Resource).toBe(
      'arn:aws:ssm:us-east-1:233416806179:document/rae-portfolio-configure-instance-dev',
    );

    const documentResources = sendCommand
      .map(s => s.Resource)
      .filter(r => typeof r === 'string' && r.includes(':document/'))
      .sort();
    expect(documentResources).toEqual([
      'arn:aws:ssm:us-east-1:233416806179:document/rae-portfolio-configure-instance-dev',
      'arn:aws:ssm:us-east-1:233416806179:document/rae-portfolio-deploy-theme-dev',
    ]);
    for (const r of documentResources) {
      expect(r).not.toContain('*');
    }
  });

  test('instance config: output names the document', () => {
    expect(template.findOutputs('*')).toHaveProperty('InstanceConfigDocumentName');
  });

  test('theme deploy: outputs name the bucket, document and instance role', () => {
    const outputs = template.findOutputs('*');
    expect(outputs).toHaveProperty('ThemeArtifactsBucketName');
    expect(outputs).toHaveProperty('ThemeDeployDocumentName');
    expect(outputs).toHaveProperty('WordPressSsmInstanceRoleName');
  });
});

describe('RaePortfolioStack (prod)', () => {
  const prodProps = {
    env: { account: '233416806179', region: 'us-east-1' },
    envName: 'prod',
    domainName: 'rae-dev.com',
    certificateArn:
      'arn:aws:acm:us-east-1:233416806179:certificate/00000000-0000-0000-0000-000000000000',
  };

  test('manages apex, www, api and media records by default', () => {
    const app = new cdk.App();
    const template = Template.fromStack(new RaePortfolioStack(app, 'RaePortfolioProd', prodProps));
    // The frontend distribution must list www too, or CloudFront 403s it.
    const dists = Object.values(template.findResources('AWS::CloudFront::Distribution')) as Array<{
      Properties: { DistributionConfig: { Aliases?: string[] } };
    }>;
    const aliases = dists.map(d => d.Properties.DistributionConfig.Aliases ?? []);
    expect(aliases).toContainEqual(['rae-dev.com', 'www.rae-dev.com']);
    template.hasResourceProperties('AWS::Route53::RecordSet', { Name: 'rae-dev.com.', Type: 'A' });
    template.hasResourceProperties('AWS::Route53::RecordSet', {
      Name: 'www.rae-dev.com.',
      Type: 'CNAME',
    });
    template.hasResourceProperties('AWS::Route53::RecordSet', {
      Name: 'api.rae-dev.com.',
      Type: 'A',
    });
    template.hasResourceProperties('AWS::Route53::RecordSet', {
      Name: 'media.rae-dev.com.',
      Type: 'A',
    });
  });

  test('uses the Lightsail-packaged WordPress blueprint, a bash-run setup script and an explicit firewall', () => {
    const app = new cdk.App();
    const template = Template.fromStack(new RaePortfolioStack(app, 'RaePortfolioProd', prodProps));
    const instance = Object.values(template.findResources('AWS::Lightsail::Instance'))[0] as {
      Properties: {
        InstanceName: string;
        BlueprintId: string;
        UserData: string;
        Networking: { Ports: Array<{ FromPort: number; Cidrs: string[] }> };
      };
    };
    expect(instance.Properties.BlueprintId).toBe('wordpress_ls_1_0');
    // Name carries the blueprint generation so a blueprint change can be a
    // CloudFormation replacement (custom-named resources can't be replaced
    // in place). Dev's legacy Bitnami instance keeps the bare name.
    expect(instance.Properties.InstanceName).toBe('rae-portfolio-wp-prod-ls10');
    // Lightsail runs user-data under /bin/sh; the real script must be handed to bash.
    expect(instance.Properties.UserData).toMatch(/^#!\/bin\/sh\n/);
    expect(instance.Properties.UserData).toContain('bash /root/rae-wp-setup.sh');
    expect(instance.Properties.UserData).toContain("cat > /root/rae-wp-setup.sh <<'RAE_SETUP_EOF'");
    // The script must handle both layouts and never use IMDSv1.
    expect(instance.Properties.UserData).toContain('/var/www/html/wp-load.php');
    expect(instance.Properties.UserData).toContain('/opt/bitnami/wordpress');
    expect(instance.Properties.UserData).toContain('X-aws-ec2-metadata-token');
    // wp-cli lives in /usr/local/bin, which cloud-init's PATH omits.
    expect(instance.Properties.UserData).toContain('export PATH=/usr/local/sbin:/usr/local/bin');
    // The Lightsail image's HTTP→HTTPS vhost redirect must be disabled for CloudFront.
    expect(instance.Properties.UserData).toContain('000-default.conf');
    // Pretty permalinks need mod_rewrite + AllowOverride; the image ships neither.
    expect(instance.Properties.UserData).toContain('a2enmod -q rewrite');
    expect(instance.Properties.UserData).toContain('AllowOverride All');
    expect(instance.Properties.UserData).toContain('rewrite flush --hard');
    expect(instance.Properties.UserData).toContain('unattended-upgrades');
    expect(instance.Properties.UserData).toContain('api.rae-dev.com');
    // With no SSH addresses configured, only HTTP is open: SSH fails closed
    // and 443 is never opened (Apache's default-ssl vhost would bypass CloudFront).
    const ports = instance.Properties.Networking.Ports.map(p => p.FromPort).sort((a, b) => a - b);
    expect(ports).toEqual([80]);
  });

  test('firewall: SSH is open only to the configured addresses, and never over IPv6', () => {
    const app = new cdk.App();
    const template = Template.fromStack(
      new RaePortfolioStack(app, 'RaePortfolioProd', {
        ...prodProps,
        sshAllowedCidrs: ['203.0.113.7/32', '198.51.100.0/24'],
      })
    );
    const instance = Object.values(template.findResources('AWS::Lightsail::Instance'))[0] as {
      Properties: {
        Networking: {
          Ports: Array<{ FromPort: number; ToPort: number; Cidrs?: string[]; Ipv6Cidrs?: string[] }>;
        };
      };
    };
    const ports = instance.Properties.Networking.Ports;
    expect(ports.map(p => p.FromPort).sort((a, b) => a - b)).toEqual([22, 80]);
    const ssh = ports.find(p => p.FromPort === 22);
    expect(ssh?.ToPort).toBe(22);
    expect(ssh?.Cidrs).toEqual(['203.0.113.7/32', '198.51.100.0/24']);
    expect(ssh?.Ipv6Cidrs).toBeUndefined();
  });

  test('WordPress origin: CloudFront sends the origin-verify secret from SSM, not a literal', () => {
    const app = new cdk.App();
    const template = Template.fromStack(new RaePortfolioStack(app, 'RaePortfolioProd', prodProps));
    // The secret arrives as a CloudFormation SSM parameter, resolved at deploy time.
    const params = template.findParameters('*', {
      Type: 'AWS::SSM::Parameter::Value<String>',
      Default: '/rae-portfolio/prod/origin-verify-secret',
    });
    const paramIds = Object.keys(params);
    expect(paramIds).toHaveLength(1);

    const distributions = Object.values(
      template.findResources('AWS::CloudFront::Distribution')
    ) as Array<{
      Properties: {
        DistributionConfig: {
          Origins: Array<{
            DomainName: unknown;
            OriginCustomHeaders?: Array<{ HeaderName: string; HeaderValue: unknown }>;
          }>;
        };
      };
    }>;
    const withHeader = distributions.flatMap(d =>
      d.Properties.DistributionConfig.Origins.filter(o =>
        (o.OriginCustomHeaders ?? []).some(h => h.HeaderName === 'X-Origin-Verify')
      )
    );
    // Only the WordPress origin carries it (not the frontend or media buckets).
    expect(withHeader).toHaveLength(1);
    const header = withHeader[0].OriginCustomHeaders?.find(h => h.HeaderName === 'X-Origin-Verify');
    expect(header?.HeaderValue).toEqual({ Ref: paramIds[0] });
    // The forwarding headers WordPress relies on are still sent.
    const names = withHeader[0].OriginCustomHeaders?.map(h => h.HeaderName);
    expect(names).toEqual(expect.arrayContaining(['X-Forwarded-Host', 'X-Forwarded-Proto']));
  });

  test('CORS policy lists each origin once (CloudFront rejects duplicates) and allows www', () => {
    const app = new cdk.App();
    const template = Template.fromStack(new RaePortfolioStack(app, 'RaePortfolioProd', prodProps));
    const policies = (Object.values(
      template.findResources('AWS::CloudFront::ResponseHeadersPolicy')
    ) as Array<{
      Properties: {
        ResponseHeadersPolicyConfig: { CorsConfig: { AccessControlAllowOrigins: { Items: string[] } } };
      };
    }>).filter(policy => policy.Properties.ResponseHeadersPolicyConfig.CorsConfig);
    // Both policies: wp-admin/static, and the public API at `/`.
    expect(policies).toHaveLength(2);
    for (const policy of policies) {
      const origins = policy.Properties.ResponseHeadersPolicyConfig.CorsConfig.AccessControlAllowOrigins.Items;
      expect(new Set(origins).size).toBe(origins.length);
      expect(origins).toContain('https://rae-dev.com');
      expect(origins).toContain('https://www.rae-dev.com');
    }
  });

  test('public REST API behaviour: prod allows exactly its own origins and stays anonymous', () => {
    const app = new cdk.App();
    const template = Template.fromStack(new RaePortfolioStack(app, 'RaePortfolioProd', prodProps));
    const { behavior, cachePolicy, corsPolicy } = apiBehavior(template);
    expect(cachePolicy.Name).toBe('rae-portfolio-wp-api-prod');
    expect(cachePolicy.DefaultTTL).toBe(180);
    expect(cachePolicy.MaxTTL).toBe(180);
    expect(behavior.OriginRequestPolicyId).toBeUndefined();
    expect(cachePolicy.ParametersInCacheKeyAndForwardedToOrigin.CookiesConfig).toEqual({ CookieBehavior: 'none' });
    expect(cachePolicy.ParametersInCacheKeyAndForwardedToOrigin.HeadersConfig).toEqual({ HeaderBehavior: 'none' });
    expect(corsPolicy.CorsConfig.OriginOverride).toBe(true);
    expect(corsPolicy.CorsConfig.AccessControlAllowCredentials).toBe(false);
    expect([...corsPolicy.CorsConfig.AccessControlAllowOrigins.Items].sort()).toEqual([
      'http://localhost:5173',
      'https://rae-dev.com',
      'https://www.rae-dev.com',
    ]);
  });

  test('manageApexDns=false holds back only the apex and www records (cutover window)', () => {
    const app = new cdk.App();
    const template = Template.fromStack(
      new RaePortfolioStack(app, 'RaePortfolioProd', { ...prodProps, manageApexDns: false })
    );
    const records = Object.values(template.findResources('AWS::Route53::RecordSet')).map(
      r => (r as { Properties: { Name: string } }).Properties.Name
    );
    expect(records).not.toContain('rae-dev.com.');
    expect(records).not.toContain('www.rae-dev.com.');
    expect(records).toContain('api.rae-dev.com.');
    expect(records).toContain('media.rae-dev.com.');
    // Distributions still exist — only the two DNS records are deferred.
    template.resourceCountIs('AWS::CloudFront::Distribution', 3);
  });

  test('deploy role trusts only the GitHub `prod` environment and imports the OIDC provider', () => {
    const app = new cdk.App();
    const template = Template.fromStack(new RaePortfolioStack(app, 'RaePortfolioProd', prodProps));
    // The OIDC provider is an account singleton owned by the dev stack.
    template.resourceCountIs('Custom::AWSCDKOpenIdConnectProvider', 0);
    // Project-prefixed: the bare `github-deploy-prod` name is taken by
    // another project in the same account.
    template.hasResourceProperties('AWS::IAM::Role', {
      RoleName: 'rae-portfolio-github-deploy-prod',
      AssumeRolePolicyDocument: {
        Statement: [
          {
            Condition: {
              StringEquals: {
                'token.actions.githubusercontent.com:sub':
                  'repo:rae004/rae-dev-portfolio-2026:environment:prod',
              },
            },
          },
        ],
      },
    });
  });

  test('theme deploy: prod role runs only the prod document on prod-tagged instances', () => {
    const app = new cdk.App();
    const template = Template.fromStack(new RaePortfolioStack(app, 'RaePortfolioProd', prodProps));
    const statements = Object.values(template.findResources('AWS::IAM::Policy'))
      .filter(p => JSON.stringify(p.Properties.Roles ?? []).includes('GithubDeployRole'))
      .flatMap(
        p =>
          p.Properties.PolicyDocument.Statement as Array<{
            Sid?: string;
            Resource: unknown;
            Condition?: Record<string, Record<string, unknown>>;
          }>,
      );

    expect(statements.find(s => s.Sid === 'RunThemeDeployDocument')!.Resource).toBe(
      'arn:aws:ssm:us-east-1:233416806179:document/rae-portfolio-deploy-theme-prod',
    );
    expect(statements.find(s => s.Sid === 'OnThisEnvironmentsInstances')!.Condition).toEqual({
      StringEquals: {
        'ssm:resourceTag/Project': 'RaePortfolio',
        'ssm:resourceTag/Environment': 'prod',
      },
    });
    template.hasResourceProperties('AWS::IAM::Role', { RoleName: 'rae-portfolio-wp-ssm-prod' });
  });
});

// A change to the Lightsail instance's UserData makes CloudFormation REPLACE
// the instance, destroying the live WordPress server and its data. The text
// comes from `wordpressSetupScript` in lib/rae-portfolio-stack.ts and embeds
// per-environment values, so each stack has its own hash. If this test
// fails you changed the user-data. Only go on if a replacement is intended
// and planned (new instance, static IP, data migration); then update the
// hash. To change what a RUNNING instance does (for example the health
// check), edit wordpress/scripts/configure-instance.sh instead.
describe('Lightsail instance user-data guard', () => {
  const pinned: Record<string, string> = {
    dev: 'c4d32fe6a6d856f08080a867cfc4b14f02bdc027a954bfaa3c469e409e511138',
    prod: 'e55e3df9c979c293c15ddb59ed03b5b14e52bdecf9343dab7830716418f77e75',
  };
  test.each(['dev', 'prod'])('%s user-data is unchanged (a change replaces the instance)', envName => {
    const app = new cdk.App();
    const template = Template.fromStack(
      new RaePortfolioStack(app, `Guard${envName}`, {
        env: { account: '233416806179', region: 'us-east-1' },
        envName,
        domainName: 'rae-dev.com',
        certificateArn:
          'arn:aws:acm:us-east-1:233416806179:certificate/00000000-0000-0000-0000-000000000000',
      }),
    );
    const instances = Object.values(template.findResources('AWS::Lightsail::Instance')) as Array<{
      Properties: { UserData: string };
    }>;
    expect(instances).toHaveLength(1);
    const hash = createHash('sha256').update(instances[0].Properties.UserData).digest('hex');
    expect(hash).toBe(pinned[envName]);
  });
});

describe('RaePortfolioStack (no cert)', () => {
  test('skips Route 53 record creation when no certificate is provided', () => {
    const app = new cdk.App();
    const stack = new RaePortfolioStack(app, 'RaePortfolioDevNoCert', {
      env: { account: '233416806179', region: 'us-east-1' },
      envName: 'dev',
      domainName: 'rae-dev.com',
      // certificateArn intentionally omitted
      wordpressBlueprintId: 'wordpress',
    });
    const template = Template.fromStack(stack);
    template.resourceCountIs('AWS::Route53::RecordSet', 0);
    // Distributions are still created without the alias records
    template.resourceCountIs('AWS::CloudFront::Distribution', 3);
  });
});

describe('parseSshAllowedCidrs', () => {
  test('unset or blank means no addresses (SSH closed)', () => {
    expect(parseSshAllowedCidrs(undefined)).toEqual([]);
    expect(parseSshAllowedCidrs('')).toEqual([]);
    expect(parseSshAllowedCidrs(' , ')).toEqual([]);
  });

  test('a bare address becomes a /32 and CIDRs pass through', () => {
    expect(parseSshAllowedCidrs('203.0.113.7, 198.51.100.0/24')).toEqual([
      '203.0.113.7/32',
      '198.51.100.0/24',
    ]);
  });

  test('rejects anything that is not an IPv4 address or CIDR', () => {
    expect(() => parseSshAllowedCidrs('not-an-ip')).toThrow(/SSH_ALLOWED_CIDRS/);
    expect(() => parseSshAllowedCidrs('203.0.113.300')).toThrow(/SSH_ALLOWED_CIDRS/);
    expect(() => parseSshAllowedCidrs('203.0.113.7/33')).toThrow(/SSH_ALLOWED_CIDRS/);
    expect(() => parseSshAllowedCidrs('2001:db8::1')).toThrow(/SSH_ALLOWED_CIDRS/);
  });

  test('refuses a /0 range, which would reopen SSH to everyone', () => {
    expect(() => parseSshAllowedCidrs('0.0.0.0/0')).toThrow(/whole internet/);
  });
});

// The read-only role the pull request `cdk diff` job assumes
// (.github/workflows/infra-diff.yml). PR jobs run the PR's own code, so it
// may only read the two deployed templates.
describe('GitHub infra-diff role', () => {
  const props = {
    env: { account: '233416806179', region: 'us-east-1' },
    domainName: 'rae-dev.com',
    certificateArn:
      'arn:aws:acm:us-east-1:233416806179:certificate/00000000-0000-0000-0000-000000000000',
  };
  const synth = (envName: string, id: string) =>
    Template.fromStack(new RaePortfolioStack(new cdk.App(), id, { ...props, envName }));

  const rolesNamed = (template: Template) =>
    Object.entries(template.findResources('AWS::IAM::Role')).filter(
      ([, role]) =>
        (role as { Properties: { RoleName?: string } }).Properties.RoleName === 'rae-portfolio-github-infra-diff',
    );

  test('exists in the dev stack only', () => {
    expect(rolesNamed(synth('dev', 'RaePortfolioDev'))).toHaveLength(1);
    const prod = synth('prod', 'RaePortfolioProd');
    expect(rolesNamed(prod)).toHaveLength(0);
    expect(JSON.stringify(prod.toJSON())).not.toContain('GithubInfraDiff');
  });

  test('trusts only the infra-diff GitHub Environment of this repository', () => {
    const template = synth('dev', 'RaePortfolioDev');
    const [[, role]] = rolesNamed(template);
    const trust = (role as {
      Properties: { AssumeRolePolicyDocument: { Statement: unknown[] }; MaxSessionDuration: number };
    }).Properties;
    expect(trust.MaxSessionDuration).toBe(3600);
    expect(trust.AssumeRolePolicyDocument.Statement).toEqual([
      {
        Action: 'sts:AssumeRoleWithWebIdentity',
        Effect: 'Allow',
        Condition: {
          StringEquals: {
            'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
            'token.actions.githubusercontent.com:sub':
              'repo:rae004/rae-dev-portfolio-2026:environment:infra-diff',
          },
        },
        Principal: { Federated: expect.anything() },
      },
    ]);
  });

  test('may do exactly cloudformation:GetTemplate on the two stacks', () => {
    const template = synth('dev', 'RaePortfolioDev');
    const [[roleId]] = rolesNamed(template);
    const policies = Object.values(template.findResources('AWS::IAM::Policy')).filter(policy =>
      JSON.stringify((policy as { Properties: { Roles?: unknown } }).Properties.Roles ?? []).includes(`"${roleId}"`),
    ) as Array<{ Properties: { PolicyDocument: { Statement: unknown[] } } }>;
    expect(policies).toHaveLength(1);
    expect(policies[0].Properties.PolicyDocument.Statement).toEqual([
      {
        Action: 'cloudformation:GetTemplate',
        Effect: 'Allow',
        Resource: [
          'arn:aws:cloudformation:us-east-1:233416806179:stack/RaePortfolioDev/*',
          'arn:aws:cloudformation:us-east-1:233416806179:stack/RaePortfolioProd/*',
        ],
      },
    ]);
    // DescribeStacks would resolve the origin-verify SSM parameter into the
    // (public) workflow log; nothing broader than GetTemplate may creep in.
    const text = JSON.stringify(policies);
    expect(text).not.toMatch(/cloudformation:Describe/);
    expect(text).not.toMatch(/"Action":"\*"|cloudformation:\*|"\*"/);
  });

  test('has no managed policies attached', () => {
    const [[, role]] = rolesNamed(synth('dev', 'RaePortfolioDev'));
    expect((role as { Properties: { ManagedPolicyArns?: unknown } }).Properties.ManagedPolicyArns).toBeUndefined();
  });

  test('outputs the role ARN in the dev stack only', () => {
    expect(synth('dev', 'RaePortfolioDev').toJSON().Outputs).toHaveProperty('GithubInfraDiffRoleArn');
    expect(synth('prod', 'RaePortfolioProd').toJSON().Outputs).not.toHaveProperty('GithubInfraDiffRoleArn');
  });

  test('the prod stack name matches bin/infrastructure.ts and the workflow', () => {
    const bin = fs.readFileSync(path.join(__dirname, '..', 'bin', 'infrastructure.ts'), 'utf8');
    expect(bin).toContain(`new RaePortfolioStack(app, '${PROD_STACK_NAME}',`);
    expect(bin).toContain("new RaePortfolioStack(app, 'RaePortfolioDev',");
    const workflow = fs.readFileSync(
      path.join(__dirname, '..', '..', '.github', 'workflows', 'infra-diff.yml'),
      'utf8',
    );
    expect(workflow).toMatch(/^ {2}DEV_STACK: RaePortfolioDev$/m);
    expect(workflow).toMatch(new RegExp(`^ {2}PROD_STACK: ${PROD_STACK_NAME}$`, 'm'));
  });

  test('the diff workflow never uses pull_request_target and its diff job has no AWS access', () => {
    const workflow = fs.readFileSync(
      path.join(__dirname, '..', '..', '.github', 'workflows', 'infra-diff.yml'),
      'utf8',
    );
    expect(workflow).not.toMatch(/^\s*pull_request_target:/m);
    const diffJob = workflow
      .slice(workflow.indexOf('\n  diff:'))
      .split('\n')
      .filter(line => !line.trim().startsWith('#'))
      .join('\n');
    expect(diffJob).not.toMatch(/id-token|environment:|configure-aws-credentials/);
  });
});

// The roles `cdk deploy` from main assumes (.github/workflows/
// infra-deploy.yml). They are powerful, so what they trust and where the
// workflow can run are pinned here.
describe('GitHub infra-deploy roles', () => {
  const props = {
    env: { account: '233416806179', region: 'us-east-1' },
    domainName: 'rae-dev.com',
    certificateArn:
      'arn:aws:acm:us-east-1:233416806179:certificate/00000000-0000-0000-0000-000000000000',
  };
  const synth = (envName: string, id: string) =>
    Template.fromStack(new RaePortfolioStack(new cdk.App(), id, { ...props, envName }));
  type Role = { Properties: { RoleName?: string; AssumeRolePolicyDocument: { Statement: unknown[] } } };
  const roleNamed = (template: Template, name: string) =>
    Object.entries(template.findResources('AWS::IAM::Role')).filter(
      ([, role]) => (role as Role).Properties.RoleName === name,
    ) as Array<[string, Role]>;
  const statementsOf = (template: Template, roleId: string) =>
    (Object.values(template.findResources('AWS::IAM::Policy')).filter(policy =>
      JSON.stringify((policy as { Properties: { Roles?: unknown } }).Properties.Roles ?? []).includes(`"${roleId}"`),
    ) as Array<{ Properties: { PolicyDocument: { Statement: unknown[] } } }>).flatMap(
      policy => policy.Properties.PolicyDocument.Statement,
    );

  test.each([
    ['dev', 'RaePortfolioDev'],
    ['prod', PROD_STACK_NAME],
  ])('the %s role trusts only its own main-only Environment and reaches only its own stack', (target, stackName) => {
    const template = synth('dev', 'RaePortfolioDev');
    const roles = roleNamed(template, `rae-portfolio-github-infra-deploy-${target}`);
    expect(roles).toHaveLength(1);
    const [[roleId, role]] = roles;
    expect(role.Properties.AssumeRolePolicyDocument.Statement).toEqual([
      {
        Action: 'sts:AssumeRoleWithWebIdentity',
        Effect: 'Allow',
        Condition: {
          StringEquals: {
            'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
            'token.actions.githubusercontent.com:sub': `repo:rae004/rae-dev-portfolio-2026:environment:infra-${target}`,
          },
        },
        Principal: { Federated: expect.anything() },
      },
    ]);
    expect(statementsOf(template, roleId)).toEqual([
      {
        Action: 'sts:AssumeRole',
        Effect: 'Allow',
        Resource: [
          'arn:aws:iam::233416806179:role/cdk-hnb659fds-deploy-role-233416806179-us-east-1',
          'arn:aws:iam::233416806179:role/cdk-hnb659fds-file-publishing-role-233416806179-us-east-1',
        ],
      },
      {
        Action: [
          'cloudformation:DescribeChangeSet',
          'cloudformation:ExecuteChangeSet',
          'cloudformation:DeleteChangeSet',
          'cloudformation:DescribeStacks',
          'cloudformation:DescribeStackEvents',
        ],
        Effect: 'Allow',
        Resource: `arn:aws:cloudformation:us-east-1:233416806179:stack/${stackName}/*`,
      },
    ]);
  });

  test('both live in the dev stack only, with their outputs', () => {
    const dev = synth('dev', 'RaePortfolioDev').toJSON();
    expect(dev.Outputs).toHaveProperty('GithubInfraDeployDevRoleArn');
    expect(dev.Outputs).toHaveProperty('GithubInfraDeployProdRoleArn');
    expect(JSON.stringify(synth('prod', PROD_STACK_NAME).toJSON())).not.toContain('GithubInfraDeploy');
  });

  const workflow = (name: string) =>
    fs
      .readFileSync(path.join(__dirname, '..', '..', '.github', 'workflows', name), 'utf8')
      .split('\n')
      .filter(line => !line.trim().startsWith('#'))
      .join('\n');

  test('the deploy workflows never run for a pull request', () => {
    const entry = workflow('infra-deploy.yml');
    const stack = workflow('infra-deploy-stack.yml');
    const release = workflow('release.yml');
    for (const text of [entry, stack, release]) {
      expect(text).not.toMatch(/pull_request/);
    }
    // The manual workflow has no push trigger: the release is the one flow.
    expect(entry).toMatch(/^on:\n {2}workflow_dispatch:\n\n?permissions:/m);
    expect(stack).toMatch(/^on:\n {2}workflow_call:$/m);
    expect(release).toMatch(/^on:\n {2}push:\n {4}branches: \[main\]$/m);
    expect(entry.match(/if: github\.ref == 'refs\/heads\/main'/g)).toHaveLength(2);
  });

  test.each(['infra-deploy.yml', 'release.yml'])(
    '%s deploys the stacks and Environments the roles are made for',
    name => {
      const text = workflow(name);
      expect(text).toMatch(/environment: infra-dev\n {6}stack: RaePortfolioDev\n/);
      expect(text).toMatch(new RegExp(`environment: infra-prod\\n {6}stack: ${PROD_STACK_NAME}\\n`));
      expect(text.match(/uses: \.\/\.github\/workflows\/infra-deploy-stack\.yml/g)).toHaveLength(2);
    },
  );

  test('in a release, infrastructure goes first in each environment and its absence never passes silently', () => {
    const release = workflow('release.yml');
    const job = (name: string) => {
      const start = release.indexOf(`\n  ${name}:\n`);
      expect(start).toBeGreaterThan(-1);
      const rest = release.slice(start + 1);
      const next = rest.slice(1).search(/\n {2}[a-z-]+:\n/);
      return next === -1 ? rest : rest.slice(0, next + 1);
    };
    const devOk =
      "(needs.infra-dev.result == 'success' || (needs.infra-dev.result == 'skipped' && needs.infra-plan.outputs.dev != 'true'))";
    const prodOk =
      "(needs.infra-prod.result == 'success' || (needs.infra-prod.result == 'skipped' && needs.infra-plan.outputs.prod != 'true'))";
    for (const name of ['deploy-frontend-dev', 'deploy-theme-dev', 'configure-instance-dev']) {
      const text = job(name);
      expect(text).toContain('needs: [release, infra-plan, infra-dev]');
      expect(text).toContain("needs.infra-plan.result == 'success'");
      expect(text).toContain(devOk);
    }
    for (const name of ['deploy-frontend-prod', 'deploy-theme-prod', 'configure-instance-prod']) {
      const text = job(name);
      const dev = name.replace('-prod', '-dev');
      expect(text).toContain(`needs: [release, infra-plan, ${dev}, infra-prod]`);
      expect(text).toContain("needs.infra-plan.result == 'success'");
      expect(text).toContain(`needs.${dev}.result == 'success'`);
      expect(text).toContain(prodOk);
    }
    const prod = job('infra-prod');
    expect(prod).toContain("needs.infra-plan.outputs.prod == 'true'");
    expect(prod).toContain(devOk);
    for (const dev of ['deploy-frontend-dev', 'deploy-theme-dev', 'configure-instance-dev']) {
      expect(prod).toContain(`needs.${dev}.result == 'success'`);
    }
    expect(job('infra-dev')).toContain("needs.infra-plan.outputs.dev == 'true'");
    // The plan job holds only the read-only role.
    const plan = job('infra-plan');
    expect(plan).toContain('environment: infra-diff');
    expect(plan).toContain('role-to-assume: ${{ vars.AWS_DIFF_ROLE_ARN }}');
    expect(plan).not.toMatch(/cdk deploy|execute-change-set/);
  });

  test('synthesis happens before the AWS role is taken, and nothing is executed before the check', () => {
    const stack = workflow('infra-deploy-stack.yml');
    const order = ['pnpm install --frozen-lockfile', 'cdk synth', 'configure-aws-credentials', '--method prepare-change-set', 'infra-deploy-check.mjs', 'execute-change-set'].map(
      marker => stack.indexOf(marker),
    );
    expect(order.every(index => index > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(stack).not.toMatch(/--no-version-reporting/);
  });
});

describe('nightly database backup (prod only)', () => {
  const baseProps = {
    env: { account: '233416806179', region: 'us-east-1' },
    domainName: 'rae-dev.com',
    certificateArn:
      'arn:aws:acm:us-east-1:233416806179:certificate/00000000-0000-0000-0000-000000000000',
  };
  let prod: Template;
  let dev: Template;

  beforeAll(() => {
    prod = Template.fromStack(
      new RaePortfolioStack(new cdk.App(), 'RaePortfolioProd', { ...baseProps, envName: 'prod' }),
    );
    dev = Template.fromStack(
      new RaePortfolioStack(new cdk.App(), 'RaePortfolioDev', { ...baseProps, envName: 'dev' }),
    );
  });

  test('the backup bucket is private, TLS-only, encrypted, versioned, retained and expires old dumps', () => {
    prod.hasResource('AWS::S3::Bucket', {
      Properties: {
        BucketName: Match.objectLike({
          'Fn::Join': Match.arrayWith([Match.arrayWith(['rae-portfolio-backups-prod-'])]),
        }),
        PublicAccessBlockConfiguration: {
          BlockPublicAcls: true,
          BlockPublicPolicy: true,
          IgnorePublicAcls: true,
          RestrictPublicBuckets: true,
        },
        BucketEncryption: Match.objectLike({
          ServerSideEncryptionConfiguration: [
            Match.objectLike({ ServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' } }),
          ],
        }),
        VersioningConfiguration: { Status: 'Enabled' },
        LifecycleConfiguration: {
          Rules: [
            Match.objectLike({
              ExpirationInDays: 30,
              NoncurrentVersionExpiration: { NoncurrentDays: 7 },
              Status: 'Enabled',
            }),
          ],
        },
      },
      DeletionPolicy: 'Retain',
      UpdateReplacePolicy: 'Retain',
    });
    const policies = Object.values(prod.findResources('AWS::S3::BucketPolicy')).filter(p =>
      JSON.stringify(p.Properties.Bucket).includes('BackupBucket'),
    );
    expect(JSON.stringify(policies)).toContain('aws:SecureTransport');
  });

  test('the instance role may only write dumps and plugin lists, never read or delete', () => {
    const statements = Object.values(prod.findResources('AWS::IAM::Policy')).flatMap(
      p => p.Properties.PolicyDocument.Statement as Array<{ Sid?: string; Action: string | string[] }>,
    );
    const write = statements.find(s => s.Sid === 'WriteDatabaseBackups');
    expect(write).toBeDefined();
    expect(write!.Action).toEqual(['s3:PutObject', 's3:AbortMultipartUpload']);
    const everyAction = JSON.stringify(statements.filter(s => JSON.stringify(s).includes('BackupBucket')));
    expect(everyAction).not.toMatch(/s3:(Get|Delete|List|\*)/);
  });

  test('the backup document embeds the script and never mentions wp-config.php outside comments', () => {
    const doc = Object.values(prod.findResources('AWS::SSM::Document')).find(
      d => d.Properties.Name === 'rae-portfolio-backup-db-prod',
    )!;
    // The command Fn::Join-ed with the bucket name is an object, not a string.
    const commands = (doc.Properties.Content.mainSteps[0].inputs.runCommand as unknown[]).map(c =>
      typeof c === 'string' ? c : JSON.stringify(c),
    );
    expect(commands.some(c => c.includes('wp --allow-root'))).toBe(true);
    expect(
      commands.filter(c => !c.trimStart().startsWith('#')).some(c => c.includes('wp-config')),
    ).toBe(false);
  });

  test('a nightly association runs the document on prod-tagged instances', () => {
    prod.hasResourceProperties('AWS::SSM::Association', {
      AssociationName: 'rae-portfolio-backup-db-prod',
      ScheduleExpression: 'cron(0 7 * * ? *)',
      Targets: [
        { Key: 'tag:Project', Values: ['RaePortfolio'] },
        { Key: 'tag:Environment', Values: ['prod'] },
      ],
    });
  });

  test('dev has no backup bucket, document or association', () => {
    dev.resourceCountIs('AWS::SSM::Association', 0);
    expect(JSON.stringify(dev.toJSON())).not.toContain('rae-portfolio-backup-db');
    expect(JSON.stringify(dev.toJSON())).not.toContain('rae-portfolio-backups');
  });
});
