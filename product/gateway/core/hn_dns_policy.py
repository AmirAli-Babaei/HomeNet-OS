"""3-class DNS policy & DNS rebinding/poisoning detector (Backlog B12). Pure.

- Classifies domains strictly into: 'block', 'direct_ir' (bank/gov/ir), or 'tunnel'.
- Flags private, loopback, link-local, unspecified, CGNAT, and caller-supplied poison IPs
  so spoofed/rebinding DNS replies are never treated as healthy upstream answers.
"""
import ipaddress

CGNAT_V4 = ipaddress.ip_network('100.64.0.0/10')
DEFAULT_POISON_V4 = frozenset({'10.10.34.34', '10.10.34.35', '10.10.34.36'})


def _norm_host(domain):
    if not isinstance(domain, str):
        return None
    h = domain.strip().lower().rstrip('.')
    return h or None


def _matches(host, rules):
    for rule in rules:
        r = _norm_host(rule)
        if r and (host == r or host.endswith('.' + r)):
            return True
    return False


def classify_dns_query(domain, *, blocked=(), bank=(), gov=(), geosite_ir=()):
    """Return ('block' | 'direct_ir' | 'tunnel', reason)."""
    host = _norm_host(domain)
    if host is None:
        return ('block', 'invalid-domain')
    if _matches(host, blocked):
        return ('block', 'blocked-list')
    if _matches(host, bank):
        return ('direct_ir', 'bank')
    if _matches(host, gov):
        return ('direct_ir', 'gov')
    if _matches(host, geosite_ir):
        return ('direct_ir', 'geosite-ir')
    return ('tunnel', 'default-tunnel')


def check_answer_ip(ip_str, *, allow_private=False, poison_ips=DEFAULT_POISON_V4):
    """Return (ok, reason) for one A/AAAA answer address."""
    if not isinstance(ip_str, str) or '%' in ip_str:
        return (False, 'invalid-ip')
    try:
        ip = ipaddress.ip_address(ip_str.strip())
    except ValueError:
        return (False, 'invalid-ip')
    if str(ip) in poison_ips:
        return (False, 'known-poison-ip')
    if ip.is_unspecified:
        return (False, 'unspecified')
    if ip.is_loopback:
        return (False, 'loopback')
    if ip.is_link_local:
        return (False, 'link-local')
    if ip.is_multicast:
        return (False, 'multicast')
    if not allow_private:
        if ip.is_private:
            return (False, 'private-rebinding')
        if ip.version == 4 and ip in CGNAT_V4:
            return (False, 'cgnat-rebinding')
    return (True, 'ok')


def assess_dns_answers(answers, *, allow_private=False, poison_ips=DEFAULT_POISON_V4):
    """Assess a list of recorded A/AAAA strings; fails closed if empty or any IP is flagged."""
    if not isinstance(answers, (list, tuple)) or not answers:
        return {'ok': False, 'reason': 'empty-answers', 'flagged': []}
    flagged = []
    for addr in answers:
        ok, reason = check_answer_ip(addr, allow_private=allow_private, poison_ips=poison_ips)
        if not ok:
            flagged.append({'ip': str(addr), 'reason': reason})
    if flagged:
        return {'ok': False, 'reason': flagged[0]['reason'], 'flagged': flagged}
    return {'ok': True, 'reason': 'ok', 'flagged': []}
