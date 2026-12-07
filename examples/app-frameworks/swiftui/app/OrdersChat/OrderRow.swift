import OpenUI
import OpenUIIntelligentUI
import SwiftUI

// The app's own component. Intelligent UI has no order row: its closest components are ListItem
// (a title, description and marker, with no status or amount and no tap), Pressable (a tappable
// tile around other components) and Table (rows of cells), so the app draws one with standard
// SwiftUI views in Intelligent UI's public theme colours.

/// One order as a list row: the item, its order ID, its status as a chip and its total. Tapping it runs action, such as @OpenUrl(o.trackingUrl).
@OpenUIComponent
struct OrderRow: View {
    /// what was ordered
    var item: String
    /// the order ID
    var orderId: String
    /// pending, shipped or delivered
    var status: OrderStatus
    /// the total in USD
    var total: Double
    /// what a tap does
    var action: OpenUIActionPlan?
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.openUIIsStreaming) private var isStreaming

    var body: some View {
        Button {
            action?()
        } label: {
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(item)
                        .font(.body.weight(.medium))
                        .foregroundStyle(theme.ink.color)
                    Text(orderId)
                        .font(.subheadline)
                        .foregroundStyle(theme.muted.color)
                }
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 4) {
                    Text(total, format: .currency(code: "USD").locale(Locale(identifier: "en_US")))
                        .font(.body.weight(.medium))
                        .monospacedDigit()
                        .foregroundStyle(theme.ink.color)
                    StatusChip(status: status, theme: theme)
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
            .contentShape(.rect)
        }
        .buttonStyle(RowStyle(theme: theme))
        .disabled(action == nil || isStreaming)
        .accessibilityIdentifier("OrderRow")
    }
}

/// The status as a capsule in the tone Intelligent UI's Badge gives it.
private struct StatusChip: View {
    var status: OrderStatus
    var theme: IntelligentTheme

    var body: some View {
        let (ink, fill) = switch status {
        case .pending: (theme.badgeWarning, theme.badgeWarningSoft)
        case .shipped: (theme.info, theme.infoSoft)
        case .delivered: (theme.badgeSuccess, theme.badgeSuccessSoft)
        }
        Text(status.rawValue.capitalized)
            .font(.caption.weight(.semibold))
            .foregroundStyle(ink.color)
            .lineLimit(1)
            .padding(.horizontal, 10)
            .padding(.vertical, 3)
            .background(fill.color, in: .capsule)
    }
}

/// The row's press: Intelligent UI's pressed fill under the row while it is held.
private struct RowStyle: ButtonStyle {
    var theme: IntelligentTheme

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .background(configuration.isPressed ? theme.pressed.color : .clear,
                        in: .rect(cornerRadius: theme.radiusMd))
    }
}
