// lang-core parser/parser.ts: preprocess, stripFences, stripComments, openerCode, scanCode,
// startsProgram, STATEMENT_START, FENCE_LINE.

/// lang-core parser.ts: STATEMENT_START, `^\s*\$?[A-Za-z_]\w*\s*=(?!=)`.
func startsStatement(_ a: ArraySlice<UInt16>) -> Bool {
    var i = a.startIndex
    while i < a.endIndex && isJSWhitespace(a[i]) { i += 1 }
    if i < a.endIndex && a[i] == 36 { i += 1 }
    guard i < a.endIndex, isAlphaUnit(a[i]) else { return false }
    while i < a.endIndex && isWordUnit(a[i]) { i += 1 }
    while i < a.endIndex && isJSWhitespace(a[i]) { i += 1 }
    guard i < a.endIndex, a[i] == 61 else { return false }
    return i + 1 >= a.endIndex || a[i + 1] != 61
}

private func containsFenceMarker(_ a: ArraySlice<UInt16>) -> Bool {
    var i = a.startIndex
    while i + 2 < a.endIndex {
        if a[i] == 96 && a[i + 1] == 96 && a[i + 2] == 96 { return true }
        i += 1
    }
    return false
}

/// lang-core parser.ts: FENCE_LINE, `^[ \t]*```[ \t]*([\w.+-]*)[ \t]*(.*?)[ \t]*\r?$` (tag, rest).
private func fenceLine(_ line: ArraySlice<UInt16>) -> (tag: ArraySlice<UInt16>, rest: ArraySlice<UInt16>)? {
    func blank(_ c: UInt16) -> Bool { c == 32 || c == 9 }
    var i = line.startIndex
    while i < line.endIndex && blank(line[i]) { i += 1 }
    guard i + 3 <= line.endIndex, line[i] == 96, line[i + 1] == 96, line[i + 2] == 96 else { return nil }
    i += 3
    while i < line.endIndex && blank(line[i]) { i += 1 }
    let tagStart = i
    while i < line.endIndex && (isWordUnit(line[i]) || line[i] == 46 || line[i] == 43 || line[i] == 45) { i += 1 }
    let tag = line[tagStart..<i]
    while i < line.endIndex && blank(line[i]) { i += 1 }
    var end = line.endIndex
    if end > i && line[end - 1] == 13 { end -= 1 }
    while end > i && blank(line[end - 1]) { end -= 1 }
    let rest = line[i..<end]
    if rest.contains(where: { $0 == 13 || $0 == 0x2028 || $0 == 0x2029 }) { return nil }
    return (tag, rest)
}

/// lang-core parser.ts: openerCode (code on a fence opener's line, or nil).
private func openerCode(_ tag: ArraySlice<UInt16>, _ rest: ArraySlice<UInt16>) -> [UInt16]? {
    if startsStatement(rest) { return Array(rest) }
    if !tag.isEmpty, let first = rest.first, first == 61, rest.count == 1 || rest[rest.startIndex + 1] != 61 {
        return Array(tag) + [32] + Array(rest)
    }
    return nil
}

/// lang-core parser.ts: scanCode (an open "..." string and the bracket depth after a line).
private func scanCode(_ line: ArraySlice<UInt16>, _ open: inout Bool, _ depth: inout Int) {
    var i = line.startIndex
    while i < line.endIndex {
        let c = line[i]
        if open {
            if c == 92 { i += 1 } else if c == 34 { open = false }
        } else if c == 34 { open = true }
        else if c == 40 || c == 91 || c == 123 { depth += 1 }
        else if (c == 41 || c == 93 || c == 125) && depth > 0 { depth -= 1 }
        i += 1
    }
}

/// lang-core parser.ts: startsProgram (the first code line after blank and comment lines).
private func startsProgram(_ block: [UInt16]) -> Bool {
    var start = 0
    while true {
        var i = start
        while i < block.count && isJSWhitespace(block[i]) { i += 1 }
        guard i < block.count, block[i] == 35 || (block[i] == 47 && i + 1 < block.count && block[i + 1] == 47) else { break }
        guard let newline = block[i...].firstIndex(of: 10) else { break }
        start = newline + 1
    }
    return startsStatement(block[start...])
}

func joinLines<C: Collection>(_ lines: [C]) -> [UInt16] where C.Element == UInt16 {
    var out: [UInt16] = []
    for (i, line) in lines.enumerated() {
        if i > 0 { out.append(10) }
        out.append(contentsOf: line)
    }
    return out
}

func splitLines(_ a: [UInt16]) -> [ArraySlice<UInt16>] {
    var lines: [ArraySlice<UInt16>] = []
    var start = 0
    for (i, c) in a.enumerated() where c == 10 {
        lines.append(a[start..<i]); start = i + 1
    }
    lines.append(a[start...])
    return lines
}

/// lang-core parser.ts: stripFences. The program from markdown code fences, or the input when no
/// fence holds one.
func stripFences(_ a: [UInt16]) -> [UInt16] {
    if !containsFenceMarker(a[...]) { return a }
    var blocks: [[UInt16]] = [], outside: [ArraySlice<UInt16>] = []
    var body: [ArraySlice<UInt16>]? = nil
    var script = false, open = false, depth = 0
    for line in splitLines(a) {
        guard let fence = open ? nil : fenceLine(line) else {
            if script { continue }
            if body != nil { body!.append(line) } else { outside.append(line) }
            if open || depth > 0 || body != nil || startsStatement(line) { scanCode(line, &open, &depth) }
            continue
        }
        depth = 0
        if let lines = body {
            if !script { blocks.append(joinLines(lines)) }
            body = nil; script = false
            continue
        }
        if containsFenceMarker(fence.rest) { continue }
        let code = openerCode(fence.tag, fence.rest)
        script = stringOf(fence.tag).lowercased() == "openui-js"
        body = code.map { [$0[...]] } ?? []
    }
    if let lines = body, !script { blocks.append(joinLines(lines)) }
    if blocks.contains(where: startsProgram) { return joinLines(blocks) }
    let unfenced = outside.contains(where: startsStatement)
    return unfenced || blocks.allSatisfy({ trimJS($0[...]).isEmpty }) ? joinLines(outside) : joinLines(blocks)
}

/// lang-core parser.ts: stripComments (`//` and `#` outside strings; a string may span lines).
func stripComments(_ a: [UInt16]) -> [UInt16] {
    var quote: UInt16 = 0
    var out: [UInt16] = []
    out.reserveCapacity(a.count)
    for (index, line) in splitLines(a).enumerated() {
        if index > 0 { out.append(10) }
        var i = line.startIndex
        var cut: Int? = nil
        while i < line.endIndex {
            let c = line[i]
            if quote != 0 {
                if c == 92 && i + 1 < line.endIndex { i += 2; continue }
                if c == quote { quote = 0 }
                i += 1; continue
            }
            if c == 34 || c == 39 { quote = c; i += 1; continue }
            if (c == 47 && i + 1 < line.endIndex && line[i + 1] == 47) || c == 35 { cut = i; break }
            i += 1
        }
        if let cut { out.append(contentsOf: trimEndJS(line[line.startIndex..<cut])) } else { out.append(contentsOf: line) }
    }
    return out
}

/// lang-core parser.ts: preprocess (fences, comments, surrounding whitespace).
func preprocess(_ input: [UInt16]) -> [UInt16] {
    let trimmed = Array(trimJS(input[...]))
    return Array(trimJS(stripComments(stripFences(trimmed))[...]))
}
