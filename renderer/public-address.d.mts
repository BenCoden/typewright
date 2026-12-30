export function isPublicAddress(address: string): boolean;
export function publicAddresses(hostname: string): Promise<string[]>;
export function fixedLookup(addresses: string[]): import('node:net').LookupFunction;
