// shared/url.ts uses new URL without a base, accepting only http and https.
// Normalize their special-scheme authority and path dot segments before
// handing the URL to Foundation.
import Darwin
import Foundation

func webURL(_ source: String) -> URL? {
    let trimmed = JSWhitespace.trim(source).trimmingCharacters(in: CharacterSet(charactersIn: "\u{0}"..." "))
    // URL punctuation separates fields even when a combining mark follows it.
    let text = String(trimmed.unicodeScalars.filter { $0 != "\t" && $0 != "\n" && $0 != "\r" }).unicodeScalars
    guard let colon = text.firstIndex(of: ":") else { return nil }
    let scheme = String(text[..<colon]).lowercased()
    guard scheme == "http" || scheme == "https" else { return nil }
    let rest = text[text.index(after: colon)...].drop { $0 == "/" || $0 == "\\" }
    let authority = rest.prefix { !"/\\?#".unicodeScalars.contains($0) }
    guard let hostPort = authority.split(separator: "@", omittingEmptySubsequences: false).last,
          !hostPort.isEmpty else { return nil }
    // Foundation returns a nil port for an integer too large to represent.
    if let colon = hostPort.lastIndex(of: ":"), !hostPort[colon...].contains("]") {
        let port = hostPort[hostPort.index(after: colon)...]
        guard port.isEmpty || port.allSatisfy({ (48...57).contains($0.value) }) && UInt16(String(port)) != nil else { return nil }
    }
    let path = rest[authority.endIndex...].prefix { $0 != "?" && $0 != "#" }
    let suffix = rest[path.endIndex...]
    let address = scheme + "://" + String(authority)
        + withoutDotSegments(String(path).replacingOccurrences(of: "\\", with: "/", options: .literal))
        + String(suffix)
    // The byte-based initializer encodes Unicode without re-escaping an
    // existing percent triplet in the same component.
    guard let url = URL(dataRepresentation: Data(address.utf8), relativeTo: nil),
          var parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
          let host = parts.host, !host.isEmpty else { return nil }
    if host.hasPrefix("["), host.hasSuffix("]") {
        var ip = in6_addr()
        // Brackets and IPv6 syntax must be literal in the authority. A
        // percent-decoded domain cannot turn into a bracketed address.
        guard hostPort.first == "[", !hostPort.contains("%"),
              inet_pton(AF_INET6, String(host.dropFirst().dropLast()), &ip) == 1 else { return nil }
    } else {
        guard !host.unicodeScalars.contains(where: {
            $0.value <= 32 || $0.value == 127 || "#/%:?@[\\]<>^|".unicodeScalars.contains($0)
        }) else { return nil }
        let domain = host.hasSuffix(".") ? host.dropLast() : host[...]
        let last = domain.split(separator: ".", omittingEmptySubsequences: false).last ?? ""
        let hex = last.lowercased().hasPrefix("0x") && last.dropFirst(2).allSatisfy(\.isHexDigit)
        if !last.isEmpty && (hex || last.utf8.allSatisfy({ (48...57).contains($0) })) {
            var ip = in_addr()
            // A hexadecimal IPv4 component with no digits is zero in the
            // browser URL parser. inet_aton requires at least one digit.
            let address = domain.split(separator: ".", omittingEmptySubsequences: false)
                .map { $0.lowercased() == "0x" ? "0" : String($0) }.joined(separator: ".")
            guard inet_aton(address, &ip) == 1 else { return nil }
            let n = UInt32(bigEndian: ip.s_addr)
            parts.host = [24, 16, 8, 0].map { String((n >> $0) & 255) }.joined(separator: ".")
        } else {
            parts.host = host.lowercased()
        }
    }
    return parts.url
}

/// The browser URL parser's path state for a special scheme: `.` and `..`
/// segments, also spelled with `%2e` in either case, are removed, and one
/// that ends the path leaves a trailing slash. Foundation keeps them.
/// Segments split at the "/" byte, so a combining mark after a slash stays
/// at the start of the next segment, as in the browser, instead of forming
/// one Character with the slash.
private func withoutDotSegments(_ path: String) -> String {
    let slash = UInt8(ascii: "/")
    let bytes = Array(path.utf8)
    guard bytes.first == slash, bytes.contains(UInt8(ascii: ".")) || bytes.contains(UInt8(ascii: "%")) else {
        return path
    }
    let parts = bytes.dropFirst().split(separator: slash, omittingEmptySubsequences: false)
    var segments: [ArraySlice<UInt8>] = []
    for (index, segment) in parts.enumerated() {
        let last = index == parts.count - 1
        switch dotSegment(segment) {
        case 2:
            _ = segments.popLast()
            if last { segments.append([]) }
        case 1:
            if last { segments.append([]) }
        default:
            segments.append(segment)
        }
    }
    var output = [slash]
    for (index, segment) in segments.enumerated() {
        if index > 0 { output.append(slash) }
        output.append(contentsOf: segment)
    }
    // Valid UTF-8 split and joined at an ASCII byte stays valid.
    return String(decoding: output, as: UTF8.self)
}

/// 1 for a `.` segment, 2 for `..`, each dot also spelled `%2e` or `%2E`;
/// 0 for any other segment.
private func dotSegment(_ segment: ArraySlice<UInt8>) -> Int {
    let dot = UInt8(ascii: ".")
    var rest = segment
    var dots = 0
    // Each pass consumes one or three bytes; a third dot ends the scan.
    while let first = rest.first, dots < 3 {
        if first == dot {
            rest = rest.dropFirst()
        } else if first == UInt8(ascii: "%"), rest.dropFirst().first == UInt8(ascii: "2"),
                  let e = rest.dropFirst(2).first, e | 0x20 == UInt8(ascii: "e") {
            rest = rest.dropFirst(3)
        } else {
            return 0
        }
        dots += 1
    }
    return rest.isEmpty && dots <= 2 ? dots : 0
}
