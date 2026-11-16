import dns from 'node:dns';
let configuracao;
export function criarLookup(resolver) {
  const cache = new Map();
  return (host, options, callback) => {
    if (typeof options === 'function') { callback = options; options = {}; }
    if (!host.endsWith('.mongodb.net')) return dns.lookup(host, options, callback);
    const responder = ips => options?.all ? callback(null, ips.map(address => ({ address, family: 4 }))) : callback(null, ips[0], 4);
    const anterior = cache.get(host);
    if (anterior && anterior.expira > Date.now()) { queueMicrotask(() => responder(anterior.ips)); return; }
    resolver.resolve4(host).then(ips => {
      if (!ips.length) throw new Error('DNS do Atlas sem endereços IPv4.');
      cache.set(host, { ips, expira: Date.now() + 30000 }); responder(ips);
    }).catch(callback);
  };
}
export function opcoesDNSMongo(uri) {
  if (!new URL(uri).hostname.endsWith('.mongodb.net')) return {};
  if (!configuracao) {
    const servidores = (process.env.MONGODB_DNS_SERVERS || '1.1.1.1,8.8.8.8').split(',').map(s => s.trim()).filter(Boolean);
    // Somente este processo Node: SRV/TXT do Atlas e lookup dos seus servidores.
    dns.setServers(servidores);
    const resolver = new dns.promises.Resolver({ timeout: 3000, tries: 1 });
    resolver.setServers(servidores);
    configuracao = { family: 4, lookup: criarLookup(resolver) };
  }
  return configuracao;
}
