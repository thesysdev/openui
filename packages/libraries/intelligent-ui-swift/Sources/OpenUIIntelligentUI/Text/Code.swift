// Code: upstream's lib/Code over components/Code: a framed block (lg radius,
// a border, the surface) with a header (the language, or "code", and a Copy
// button that says Copied or Couldn't copy for 1.5 s) above the source
// (CodeBody).
import OpenUI
import SwiftUI

/// Code block with a copy button.
@OpenUIName("Code")
@OpenUIComponent
struct OIUCode: View {
    var code: String
    var language: String?
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.codePasteboard) private var pasteboard
    @Environment(\.codeFeedbackClock) private var clock
    @State private var feedback = CopyFeedback.idle
    @State private var reset: Task<Void, Never>? = nil
    @State private var hovering = false

    private enum CopyFeedback {
        case idle, copied, failed

        var presentation: (title: String, label: String, icon: String) {
            switch self {
            case .idle: ("Copy", "Copy code", "copy")
            case .copied: ("Copied", "Copied", "check")
            case .failed: ("Couldn't copy", "Couldn't copy code", "x")
            }
        }
    }

    private func copyCode() {
        feedback = pasteboard.write(code) ? .copied : .failed
        reset?.cancel()
        let clock = clock
        reset = Task {
            try? await clock.sleep(for: .milliseconds(1500))
            guard !Task.isCancelled else { return }
            feedback = .idle
            reset = nil
        }
    }

    /// The language with CSS-collapsible whitespace collapsed, at most
    /// 4 KiB of it, so its one-line layout stays bounded.
    static func languageLabel(_ language: String) -> String {
        var bytes: [UInt8] = []
        var space = false
        for byte in language.utf8 {
            if byte == 32 || byte == 9 || byte == 10 || byte == 13 {
                space = !bytes.isEmpty
            } else {
                if bytes.count >= 4096 && byte & 0xc0 != 0x80 { break }
                if space { bytes.append(32); space = false }
                bytes.append(byte)
            }
        }
        return String(decoding: bytes, as: UTF8.self)
    }

    private var header: some View {
        let language = language ?? ""
        let label = language.isEmpty ? "code" : Self.languageLabel(language)
        let copy = feedback.presentation
        let tint = hovering ? theme.ink : theme.muted
        return HStack(spacing: 0) {
            SwiftUI.Text(verbatim: label)
                .lineLimit(1)
                .fixedSize()
                .selectableOnceComplete()
                .id(ExactText(text: label))
            Spacer(minLength: 0)
            Button(action: copyCode) {
                HStack(spacing: 5) {
                    if let icon = LucideDrawing(name: copy.icon, tint: tint.color) {
                        icon.frame(width: 14, height: 14)
                    }
                    SwiftUI.Text(verbatim: copy.title)
                }
                .padding(.horizontal, 8)
                .padding(.vertical, 4)
                .foregroundStyle(tint.color)
                .background(hovering ? theme.hover.color : .clear, in: RoundedRectangle(cornerRadius: 6))
                .contentShape(Rectangle())
            }
            .fixedSize()
            .buttonStyle(.plain)
            .onHover { hovering = $0 }
            .accessibilityLabel(SwiftUI.Text(verbatim: copy.label))
        }
        .font(.system(size: 12))
        .foregroundStyle(theme.muted.color)
        .padding(.leading, 14)
        .padding(.trailing, 8)
        .padding(.vertical, 6)
        // A narrow cell can be smaller than the header's minimum size.
        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
    }

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: theme.radiusLg, style: .circular)
        VStack(spacing: 0) {
            header
            theme.border.color.frame(height: 1).accessibilityHidden(true)
            CodeBody(source: code, ink: theme.ink)
        }
        .padding(1)
        .clipContainer(to: shape.inset(by: 1))
        .background(theme.surface.color, in: shape)
        .overlay { shape.strokeBorder(theme.border.color, lineWidth: 1).allowsHitTesting(false) }
        .onDisappear {
            reset?.cancel()
            reset = nil
            feedback = .idle
        }
    }
}
