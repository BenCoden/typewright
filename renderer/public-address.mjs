import dns from 'node:dns';
import { BlockList, isIP } from 'node:net';

/** Addresses that only mean something on this computer or its network. */
const PRIVATE_IPV4 = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8],
  ['169.254.0.0', 16], // link-local, and cloud metadata
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3], // multicast and reserved
];

const blocked = new BlockList();
for (const [address, bits] of PRIVATE_IPV4) {
  // This also covers the same address written as IPv6, such as ::ffff:7f00:1.
  blocked.addSubnet(address, bits, 'ipv4');
  // Two more ways to put an IPv4 address in an IPv6 one. The second is common on IPv6-only networks.
  blocked.addSubnet(`::${address}`, 96 + bits, 'ipv6');
  blocked.addSubnet(`64:ff9b::${address}`, 96 + bits, 'ipv6');
}
blocked.addSubnet('64:ff9b:1::', 48, 'ipv6');
blocked.addSubnet('2002::', 16, 'ipv6');
blocked.addSubnet('fc00::', 7, 'ipv6');
blocked.addSubnet('fe80::', 9, 'ipv6');
blocked.addSubnet('ff00::', 8, 'ipv6');

/** False for anything that isn't an IP address, too. */
export function isPublicAddress(address) {
  const bare = address.replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  const version = isIP(bare);
  return version !== 0 && !blocked.check(bare, version === 6 ? 'ipv6' : 'ipv4');
}

/**
 * Every address of a host, if all of them are public. Connect to one of these, not to the
 * name: a second lookup of the name could give a different answer.
 */
export async function publicAddresses(hostname) {
  const bare = hostname.replace(/^\[|\]$/g, '');
  const records = isIP(bare)
    ? [{ address: bare }]
    : await dns.promises.lookup(bare, { all: true }).catch(() => []);
  if (!records.length) throw new Error(`Could not resolve ${hostname}.`);
  if (!records.every(({ address }) => isPublicAddress(address))) {
    throw new Error('That address is not reachable for import.');
  }
  return records.map(({ address }) => address);
}

/** Makes a connection use these addresses instead of looking up the name again. */
export function fixedLookup(addresses) {
  const records = addresses.map((address) => ({ address, family: isIP(address) }));
  return (_hostname, options, callback) => {
    if (options.all) callback(null, records);
    else callback(null, records[0].address, records[0].family);
  };
}
