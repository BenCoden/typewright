import type { Server } from 'node:http';
export function startPublicProxy(findAddresses?: (hostname: string) => Promise<string[]>): Promise<Server>;
