# Embedded only after the disposable guest guards and the fixed policy plan.
assert so.if_nameindex()==[(1,'lo')]
assert not cmd('ip','-4','route','show','default') and not cmd('ip','-6','route','show','default')
interfaces={'DSL':'wan1','FIBER':'wan2','CELLULAR':'wan3'}
active={4:True,6:True}
try:
    setup()
    add_meters(router,'egress','wan')
    add_meters(sink,'ingress','recv')
    for seq,(phase,f,wan) in enumerate(expected,1):
        ready=not phase.endswith('_outage')
        if ready!=active[f]:
            route(f,'add' if ready else 'del',1,100)
            active[f]=ready
        match='iifname "lan0" udp dport 45100-45200'
        block=match if wan is None else match + ' oifname != "' + interfaces[wan] + '"'
        rules=['flush chain inet hnlab hn_route',
               'add rule inet hnlab hn_route '+match+' counter',
               'add rule inet hnlab hn_route '+block+' counter drop']
        for path_name in interfaces:
            suffix=' accept' if path_name==wan else ''
            rules.append('add rule inet hnlab hn_route '+match+' oifname "'+interfaces[path_name]+'" counter'+suffix)
        body='\n'.join(rules)+'\n'
        with inside(router):
            cmd('nft','-c','-f','-',body=body)
            cmd('nft','-f','-',body=body)
        measure(f,phase,True,seq)
finally:
    teardown()
assert not made and so.if_nameindex()==[(1,'lo')]
emit({'kind':'done','nonce':token,'namespaces_removed':3})
