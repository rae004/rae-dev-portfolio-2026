# WordPress CloudFront HTTPS Troubleshooting Quick Reference

## 🧭 Instance layout

Both environments run the Lightsail-packaged `wordpress_ls_1_0` blueprint
(dev migrated off the deprecated Bitnami image on 2026-10-24).

| | Lightsail `wordpress_ls_1_0` (dev + prod) |
|---|---|
| SSH | `admin@<ip>` |
| WordPress root | `/var/www/html` |
| `wp-config.php` | `/var/www/wp-config.php` |
| wp-cli | `sudo -u admin wp --path=/var/www/html …` |
| Restart Apache | `sudo systemctl restart apache2` |
| Apache error log | `/var/log/apache2/error.log` |
| Default admin password | `~/application_credentials` |
| Setup script log | `/var/log/wordpress-setup.log` |

First-boot gotcha: the image installs WordPress via a cloud-init `runcmd`
that runs AFTER our user-data script, so the setup script must be launched
detached (`systemd-run`) — running it inline deadlocks cloud-init. The CDK
user-data does this; if a fresh instance sits unprovisioned with Apache
down, check `cloud-init status` and `/var/log/wordpress-setup.log`.

## 🔒 The instances only answer through CloudFront

Since 2026-12-02 (issue #260) a request sent straight to an instance's IP gets
**403**, port 443 is closed, and SSH is limited to the addresses in
`SSH_ALLOWED_CIDRS` (`infrastructure/.env`). Before debugging anything else:

| Symptom | Meaning | Fix |
|---|---|---|
| `curl http://<ip>/...` → 403 | Expected | Use `https://api-dev.rae-dev.com` / `https://api.rae-dev.com`, or `curl http://127.0.0.1/...` on the instance. `/health-check.php` still answers by IP. |
| SSH times out | Your IP is not allowed | Update `SSH_ALLOWED_CIDRS`, then `cdk deploy`. No SSH needed. |
| Everything → 403 through CloudFront | CloudFront and Apache hold different secrets | On the instance: `sudo a2disconf rae-origin-verify && sudo systemctl restart apache2`, then redo the rollout. |

Full procedure: `AWS_DEPLOYMENT_GUIDE.md` → "Instance firewall and origin lock".

## 🚨 Emergency Commands

### WordPress Not Loading
```bash
# Check instance status
aws lightsail get-instances --region us-east-1 --query 'instances[?contains(name, `rae-portfolio-wp-dev`)].[name,state.name,publicIpAddress]' --output table

# Emergency direct access
ssh -i /path/to/your-key.pem admin@44.216.72.226
sudo systemctl status apache2 mariadb
```

### Mixed Content Warnings Fix
```bash
# 1. Test health check (only reports {"status":"ok"}; it no longer shows URLs)
curl -s "https://api-dev.rae-dev.com/health-check.php" | jq '.status'

# 2. Check home/siteurl on the instance (wp option get home), and if they are
#    not the https API host, add the CloudFront HTTPS block to the instance's own
#    /var/www/wp-config.php (AWS_DEPLOYMENT_GUIDE.md -> "Key wp-config.php
#    Requirements"). Edit in place; never replace the whole file, it holds
#    that server's database credentials and auth keys.
```

### Database URL Cleanup
```bash
# Fix HTTP URLs in database
ssh -i /path/to/your-key.pem admin@44.216.72.226
sudo -u admin wp search-replace 'http://api-dev.rae-dev.com' 'https://api-dev.rae-dev.com' --path=/var/www/html
sudo -u admin wp search-replace 'http://44.216.72.226' 'https://api-dev.rae-dev.com' --path=/var/www/html
```

## 📊 Health Check Interpretation

### Perfect Configuration ✅
```json
{
  "https_configured": true,
  "urls_correctly_configured": true,
  "wordpress_home": "https://api-dev.rae-dev.com",
  "wordpress_siteurl": "https://api-dev.rae-dev.com"
}
```

### Common Issues ❌

#### wp-config.php Not Updated
```json
{
  "https_configured": false,
  "wordpress_home": "http://api-dev.rae-dev.com"
}
```
**Fix**: Add the CloudFront HTTPS block to the instance's `wp-config.php` (see "Mixed Content Warnings Fix" above)

#### Database URLs Wrong  
```json
{
  "wp_home_constant": "https://api-dev.rae-dev.com",
  "wordpress_home": "http://api-dev.rae-dev.com"
}
```
**Fix**: Run database search-replace commands

## 🔧 Common Fixes

### 1. WordPress Admin Broken (Mixed Content)
```bash
# Verify asset URLs are HTTPS
curl -L -s "https://api-dev.rae-dev.com/wp-admin/" | grep -E 'href=.*\.css|src=.*\.js' | head -3

# Should show: https://api-dev.rae-dev.com/wp-includes/js/...
# If showing HTTP, deploy fixed wp-config.php
```

### 2. CloudFront Distribution Issues
```bash
# Check distribution status
aws cloudfront get-distribution --id E30OWCNPNLLE11 --query 'Distribution.Status'

# Check origin configuration
aws cloudfront get-distribution --id E30OWCNPNLLE11 --query 'Distribution.DistributionConfig.Origins.Items[0].CustomHeaders'
```

### 3. Static IP Not Attached
```bash
# Check attachment
aws lightsail get-static-ip --static-ip-name rae-portfolio-wp-ip-dev --region us-east-1

# Manual attach if needed
aws lightsail attach-static-ip --static-ip-name rae-portfolio-wp-ip-dev --instance-name rae-portfolio-wp-dev --region us-east-1
```

## 📝 Log Files

### WordPress Setup Log
```bash
ssh -i /path/to/your-key.pem admin@44.216.72.226
sudo tail -50 /var/log/wordpress-setup.log
```

### Apache Error Log
```bash
sudo tail -20 /var/log/apache2/error.log
```

### CloudFormation Events
```bash
aws cloudformation describe-stack-events --stack-name RaePortfolioDev --region us-east-1 --query 'StackEvents[?contains(ResourceStatus, `FAILED`)]'
```

## 🎯 Validation Commands

### End-to-End Test
```bash
# 1. DNS resolution
dig +short api-dev.rae-dev.com

# 2. SSL certificate
echo | openssl s_client -connect api-dev.rae-dev.com:443 2>/dev/null | openssl x509 -noout -subject

# 3. WordPress health
curl -s "https://api-dev.rae-dev.com/health-check.php" | jq '.status'

# 4. Admin accessibility  
curl -I "https://api-dev.rae-dev.com/wp-admin/" | head -3
```

### Performance Check
```bash
# Page load time
curl -w "Connect: %{time_connect}s\nTTFB: %{time_starttransfer}s\nTotal: %{time_total}s\n" -o /dev/null -s "https://api-dev.rae-dev.com/"

# Cache status
curl -I "https://api-dev.rae-dev.com/" | grep -i cache
```

## 🔄 Deployment Recovery

### Complete Re-deployment
```bash
cd infrastructure
pnpm build
pnpm cdk deploy RaePortfolioDev --require-approval never
```

### Rollback wp-config.php
```bash
ssh -i /path/to/your-key.pem admin@44.216.72.226
sudo cp /var/www/wp-config.php.original /var/www/wp-config.php
sudo systemctl restart apache2
```

## 💡 Success Indicators

1. ✅ Health check returns `https_configured: true`
2. ✅ WordPress admin loads without browser warnings
3. ✅ All assets load over HTTPS (check browser DevTools)
4. ✅ SSL Labs test shows A+ rating
5. ✅ Page loads in < 2 seconds globally

## 📞 Emergency Contacts

- **Direct IP Access**: no longer possible (403 since 2026-12-02); see "The instances only answer through CloudFront" above
- **Database Access**: phpMyAdmin at http://44.216.72.226/phpmyadmin/ (if enabled)
- **SSH Access**: admin@44.216.72.226 (requires private key, and your IP in `SSH_ALLOWED_CIDRS`)

## 🔐 Security Notes

- Default WordPress credentials: `user` / see `~/application_credentials` (change immediately)
- SSH key location: `/Users/rae004/Desktop/portfolio-dev-us-east-1.pem`
- Never commit private keys or passwords to git
- Rotate SSH keys quarterly