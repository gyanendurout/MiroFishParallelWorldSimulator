import { describe, expect, it } from "vitest";

import { embeddedIPv4, isBlockedAddress, isBlockedHostname } from "./ip-policy";

describe("isBlockedAddress (ARCHITECTURE.md section 10.2)", () => {
  it.each([
    "127.0.0.1",
    "10.0.0.5",
    "169.254.169.254",
    "::1",
    "[::1]",
    "0.0.0.0",
    "100.64.0.1",
    "172.16.0.1",
    "192.168.1.1",
    "224.0.0.1",
    "fd00::1",
    "fe80::1%eth0",
    "ff02::1",
    "::ffff:127.0.0.1",
    "::ffff:a9fe:a9fe",
    "64:ff9b::10.0.0.5",
    "64:ff9b:1::a00:5",
    "64:ff9b:1:ffff::5db8:d822",
    "::ffff:0:127.0.0.1",
    "::ffff:0:a9fe:a9fe",
    "::ffff:0:10.0.0.5",
    "not-an-address",
  ])("blocks %s", (address) => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  it.each([
    "93.184.216.34",
    "1.1.1.1",
    "2606:4700:4700::1111",
    "::ffff:93.184.216.34",
    "::ffff:0:93.184.216.34",
  ])("allows %s", (address) => {
    expect(isBlockedAddress(address)).toBe(false);
  });

  it("unwraps IPv4-mapped, SIIT-translated and NAT64 addresses", () => {
    expect(embeddedIPv4("::ffff:7f00:1")).toBe("127.0.0.1");
    expect(embeddedIPv4("::ffff:0:7f00:1")).toBe("127.0.0.1");
    expect(embeddedIPv4("0:0:0:0:ffff:0:10.0.0.5")).toBe("10.0.0.5");
    expect(embeddedIPv4("64:ff9b::a9fe:a9fe")).toBe("169.254.169.254");
    expect(embeddedIPv4("2606:4700::1111")).toBeNull();
  });

  it("blocks the whole RFC 8215 local-use NAT64 prefix, whatever IPv4 it embeds", () => {
    expect(embeddedIPv4("64:ff9b:1::5db8:d822")).toBeNull();
    expect(isBlockedAddress("64:ff9b:1::5db8:d822")).toBe(true);
  });
});

describe("isBlockedHostname", () => {
  it.each(["localhost", "api.localhost", "printer.local", "metadata.google.internal", "intranet"])(
    "blocks %s",
    (host) => {
      expect(isBlockedHostname(host)).toBe(true);
    },
  );

  it.each(["example.com", "news.example.co.uk", "93.184.216.34"])("allows %s", (host) => {
    expect(isBlockedHostname(host)).toBe(false);
  });
});
