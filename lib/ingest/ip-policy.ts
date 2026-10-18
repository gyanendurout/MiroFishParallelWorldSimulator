import { BlockList, isIP } from "node:net";

/**
 * Addresses a URL seed may never reach (ARCHITECTURE.md section 10.2 step 4; a superset of API.md
 * section 1.6). IPv4 and IPv6 use separate lists: a BlockList IPv6 subnet over ::ffff:0:0/96 would
 * also match every plain IPv4 address, so IPv4-mapped, SIIT-translated and NAT64 (64:ff9b::/96)
 * addresses are unwrapped and their embedded IPv4 is checked instead.
 */
const IPV4_BLOCKED = [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.0.2.0/24",
  "192.88.99.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "224.0.0.0/4",
  "240.0.0.0/4",
] as const;
/**
 * ::/96 covers ::, ::1 and the deprecated IPv4-compatible form. 64:ff9b:1::/48 is RFC 8215's local-use
 * NAT64 prefix: it translates to whatever IPv4 the local network chooses, so all of it is blocked.
 */
const IPV6_BLOCKED = [
  "::/96",
  "64:ff9b:1::/48",
  "100::/64",
  "2001::/23",
  "2001:db8::/32",
  "2002::/16",
  "fc00::/7",
  "fe80::/10",
  "fec0::/10",
  "ff00::/8",
] as const;

function buildList(subnets: readonly string[], type: "ipv4" | "ipv6"): BlockList {
  const list = new BlockList();
  for (const subnet of subnets) {
    const [network = "", prefix = "0"] = subnet.split("/");
    list.addSubnet(network, Number(prefix), type);
  }
  return list;
}

const V4 = buildList(IPV4_BLOCKED, "ipv4");
const V6 = buildList(IPV6_BLOCKED, "ipv6");

/** The eight 16-bit groups of an IPv6 address (zone dropped, dotted tail converted), or null. */
function hextets(address: string): number[] | null {
  let text = address.toLowerCase().split("%")[0] ?? "";
  const dotted = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text);
  if (dotted) {
    const [a, b, c, d] = dotted.slice(1).map(Number) as [number, number, number, number];
    text = `${text.slice(0, dotted.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head = "", tail] = text.split("::");
  const left = head ? head.split(":") : [];
  const right = tail === undefined ? null : tail ? tail.split(":") : [];
  const groups =
    right === null
      ? left
      : [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right];
  return groups.length === 8 ? groups.map((g) => parseInt(g, 16)) : null;
}

/**
 * The IPv4 inside ::ffff:a.b.c.d (mapped), ::ffff:0:a.b.c.d (SIIT translated, RFC 2765) or
 * 64:ff9b::a.b.c.d (NAT64 well-known prefix), else null.
 */
export function embeddedIPv4(address: string): string | null {
  const h = hextets(address);
  if (!h) return null;
  const zero = (from: number, to: number) => h.slice(from, to).every((g) => g === 0);
  const mapped = zero(0, 5) && h[5] === 0xffff;
  const translated = zero(0, 4) && h[4] === 0xffff && h[5] === 0;
  const nat64 = h[0] === 0x64 && h[1] === 0xff9b && zero(2, 6);
  if (!mapped && !translated && !nat64) return null;
  const [hi = 0, lo = 0] = [h[6], h[7]];
  return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
}

/** True for every address in a blocked range, and for anything that is not an IP address at all. */
export function isBlockedAddress(address: string): boolean {
  const bare = address.replace(/^\[|\]$/g, "");
  const version = isIP(bare);
  if (version === 4) return V4.check(bare, "ipv4");
  if (version !== 6) return true;
  const inner = embeddedIPv4(bare);
  return inner ? V4.check(inner, "ipv4") : V6.check(bare, "ipv6");
}

/** Step 2: names that resolve to internal services or can only be local (doc decision). */
export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (isIP(host.replace(/^\[|\]$/g, "")) !== 0) return false;
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    !host.includes(".")
  );
}
