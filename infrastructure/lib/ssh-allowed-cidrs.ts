// SSH_ALLOWED_CIDRS: comma-separated IPv4 addresses or CIDRs allowed to reach
// SSH on the WordPress instances (a bare address means /32). Unset or empty
// means SSH is closed on the next deploy. Kept in .env so addresses stay out
// of the repo.
export const parseSshAllowedCidrs = (raw: string | undefined): string[] =>
  (raw ?? '')
    .split(',')
    .map(entry => entry.trim())
    .filter(entry => entry.length > 0)
    .map(entry => {
      const cidr = entry.includes('/') ? entry : `${entry}/32`;
      const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/.exec(cidr);
      const octetsOk = match !== null && match.slice(1, 5).every(octet => Number(octet) <= 255);
      const prefix = match === null ? NaN : Number(match[5]);
      if (!octetsOk || !(prefix <= 32)) {
        throw new Error(`SSH_ALLOWED_CIDRS: "${entry}" is not an IPv4 address or CIDR`);
      }
      if (prefix === 0) {
        throw new Error('SSH_ALLOWED_CIDRS: a /0 range would open SSH to the whole internet');
      }
      return cidr;
    });
