// The pie and donut legend (openui-rs's PolarChartLegend, without the radar
// legend): one toggle row per slice with its share. Beside the plot it is
// 296 points tall and scrolls with up and down buttons when the rows do not
// fit; stacked below it shows six rows and "Show more". openui-rs scrolls with
// ScrollPosition and onScrollGeometryChange (iOS 18); here a ScrollViewReader
// steps by rows and the content's offset in the scroll view says where it is.
import SwiftUI

struct PolarChartLegend: View {
    nonisolated static let sideHeight: CGFloat = 296
    private static let rowHeight: CGFloat = 32
    private static let previewCount = 6
    private nonisolated static let space = "PolarChartLegend"

    let data: PolarChartData
    let total: Double
    let beside: Bool
    let hidden: Set<PolarChartData.Label>
    @Binding var showAll: Bool
    @Binding var activeLabel: PolarChartData.Label?
    let toggle: (PolarChartData.Label) -> Void

    @Environment(\.intelligentTheme) private var theme
    /// How far the rows are scrolled, in points.
    @State private var top: CGFloat = 0

    /// The most the rows can scroll under the header.
    private var maximum: CGFloat {
        max(0, CGFloat(data.slices.count) * Self.rowHeight - (Self.sideHeight - Self.rowHeight))
    }

    var body: some View {
        if beside {
            if CGFloat(data.slices.count) * Self.rowHeight > Self.sideHeight {
                ScrollViewReader { reader in
                    VStack(spacing: 0) {
                        scrollHeader(reader)
                        OIUScrollView(.vertical) {
                            LazyVStack(spacing: 0) { rows(data.slices[...]) }
                                .onGeometryChange(for: CGFloat.self) { proxy in
                                    max(0, -proxy.frame(in: .named(Self.space)).minY)
                                } action: { top = $0 }
                        }
                        .coordinateSpace(.named(Self.space))
                        .scrollIndicators(.hidden)
                        .clipContainer()
                    }
                }
                .frame(height: Self.sideHeight)
            } else {
                VStack(spacing: 0) { rows(data.slices[...]) }
                    .frame(height: Self.sideHeight)
            }
        } else {
            VStack(spacing: 4) {
                LazyVStack(spacing: 0) {
                    rows(showAll ? data.slices[...] : data.slices.prefix(Self.previewCount))
                }
                if data.slices.count > Self.previewCount {
                    Button(showAll ? "Show less" : "Show more") { showAll.toggle() }
                        .frame(maxWidth: .infinity)
                }
            }
        }
    }

    private func scrollHeader(_ reader: ScrollViewProxy) -> some View {
        HStack(spacing: 6) {
            Text(verbatim: "\(data.slices.count) labels")
                .lineLimit(1)
                .foregroundStyle(theme.muted.color)
            Spacer(minLength: 0)
            scrollButton(up: true, reader).disabled(top <= 0.5)
            scrollButton(up: false, reader).disabled(top >= maximum - 0.5)
        }
        .font(.system(size: 14, design: theme.font))
        .padding(.leading, 18)
        .padding(.trailing, 6)
        .frame(height: Self.rowHeight)
    }

    private func scrollButton(up: Bool, _ reader: ScrollViewProxy) -> some View {
        Button {
            // One row up or down from the row now at the top.
            let current = Int((top / Self.rowHeight).rounded())
            let last = Int((maximum / Self.rowHeight).rounded(.up))
            let row = max(0, min(last, current + (up ? -1 : 1)))
            if let slice = data.slices.dropFirst(row).first { reader.scrollTo(slice.id, anchor: .top) }
        } label: {
            if let icon = LucideDrawing(name: up ? "chevron-up" : "chevron-down", tint: theme.ink.color) {
                icon.frame(width: 12, height: 12)
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(up ? "Scroll legend up" : "Scroll legend down")
    }

    private func rows(_ slices: ArraySlice<PolarChartData.Slice>) -> some View {
        ForEach(slices) { slice in
            let isHidden = hidden.contains(slice.label)
            let active = activeLabel == slice.label
            let value = data.legendValue(slice, total: total)
            let label = singleLineLabel(slice.label.text)
            Button {
                toggle(slice.label)
            } label: {
                HStack(spacing: 8) {
                    RoundedRectangle(cornerRadius: 2)
                        .fill(ChartPalette.colour(slice.colourIndex, in: theme))
                        .frame(width: 10, height: 10)
                        .scaleEffect(active ? 1.3 : 1)
                        .frame(width: 32)
                    Text(verbatim: label).id(ExactText(text: label)).lineLimit(1)
                    Spacer(minLength: 2)
                    Text(verbatim: value).lineLimit(1).fixedSize()
                }
                .padding(.horizontal, 8)
                .frame(maxWidth: .infinity)
                .frame(height: Self.rowHeight)
                .font(.system(size: 14, design: theme.font))
                .foregroundStyle(theme.ink.color)
                .background(active ? theme.surface.color : .clear, in: RoundedRectangle(cornerRadius: theme.radiusMd))
                .opacity(isHidden ? 0.3 : 1)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .id(slice.id)
            .accessibilityLabel(Text(verbatim: (isHidden ? "Show " : "Hide ") + label + ", " + value))
            .onHover { over in
                if over {
                    activeLabel = slice.label
                } else if activeLabel == slice.label {
                    activeLabel = nil
                }
            }
        }
    }

    private func singleLineLabel(_ text: String) -> String {
        // CSS nowrap collapses spaces, tabs and line breaks, preserving
        // nonbreaking spaces and the original category key.
        text.unicodeScalars.split { scalar in
            scalar == " " || scalar == "\t" || scalar == "\n" || scalar == "\r"
        }.map(String.init).joined(separator: " ")
    }
}
