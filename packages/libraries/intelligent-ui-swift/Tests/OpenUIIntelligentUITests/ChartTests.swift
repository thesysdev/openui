// Chart drawn from OpenUI Lang programs, and the data and geometry behind it.
// Ported from openui-rs's ChartDataTests, ChartDrawingTests, ChartScaleTests,
// PolarChartDataTests, PolarChartGeometryTests and PolarChartDrawingTests,
// without the radar and radial cases (Chart's type is upstream's six).
#if os(macOS)
import OpenUI
import SwiftUI
import XCTest
@testable import OpenUIIntelligentUI

@MainActor
func chartInput(_ type: OIUChartType, _ rows: String, x: String? = nil, series: [String]? = nil,
                format: OIUChartFormat? = nil, stacked: Bool? = nil, height: Double? = nil) throws -> ChartInput {
    let values = try XCTUnwrap(OpenUIValue(json: rows).arrayValue)
    return ChartInput(type: type, rows: values.compactMap(OIUChartRow.init), x: x, series: series,
                      format: format, stacked: stacked, height: height)
}

@MainActor
final class ChartDataTests: XCTestCase {
    func testCategoryAndSeriesDefaultToTheFirstRow() throws {
        let data = try XCTUnwrap(CartesianChartData(chartInput(.bar, #"[{"year": "2023", "a": 1, "b": "x", "c": 2}, {"year": "2024", "a": 3, "c": 4}]"#)))
        XCTAssertEqual(data.category, "year")
        XCTAssertEqual(data.legendKeys.map(\.text), ["a", "c"])
        XCTAssertEqual(data.categories, ["2023", "2024"])
        // A missing cell is an implicit zero; present cells keep their values.
        XCTAssertEqual(data.rows[1].values[data.seriesByKey[.init("c")]!.id], 4)
    }

    func testObjectKeysPutIndexKeysFirst() throws {
        let data = try XCTUnwrap(CartesianChartData(chartInput(.line, #"[{"name": "a", "10": 1, "2": 2}]"#)))
        XCTAssertEqual(data.legendKeys.map(\.text), ["2", "10"])
    }

    func testExplicitSeriesAndXAndHeight() throws {
        let data = try XCTUnwrap(CartesianChartData(chartInput(.area, #"[{"m": "Jan", "a": 1, "b": 2}]"#, x: "m",
                                                               series: ["b"], stacked: true, height: 120)))
        XCTAssertEqual(data.legendKeys.map(\.text), ["b"])
        XCTAssert(data.stacked)
        XCTAssertEqual(data.explicitHeight, 120)
    }

    func testNoRowsOrCategoryDrawsNothing() throws {
        XCTAssert(ChartRows.hasNoRowsOrCategory(try chartInput(.bar, "[]")))
        XCTAssert(ChartRows.hasNoRowsOrCategory(try chartInput(.pie, "[{}]")))
        XCTAssertFalse(ChartRows.hasNoRowsOrCategory(try chartInput(.bar, #"[{"a": 1}]"#)))
        XCTAssertNil(CartesianChartData(try chartInput(.bar, "[]")))
    }

    func testStackedBarsDivergeBySign() throws {
        let data = try XCTUnwrap(CartesianChartData(chartInput(.bar, #"[{"x": "A", "a": 2, "b": -3, "c": 4}]"#, stacked: true)))
        let visible = data.visibility(hiding: [])
        XCTAssertEqual(visible.yMagnitude.domain, [-3, 6])
        let bars = CartesianChartGeometry(data: data, visible: visible).bars
        XCTAssertEqual(bars.map { [$0.start, $0.end] }, [[0, 2], [-3, 0], [2, 6]])
    }

    func testScatterConvertsNumericStrings() throws {
        let data = try XCTUnwrap(CartesianChartData(chartInput(.scatter, #"[{"x": "1", "y": " 2 "}, {"x": 3, "y": "0x10"}]"#, x: "x", series: ["y"])))
        XCTAssertEqual(data.rows.map(\.x), [1, 3])
        XCTAssertEqual(data.rows.compactMap { $0.values.values.first }, [2, 16])
    }

    func testPaletteFollowsUpstreamsRotation() {
        XCTAssertEqual((0..<1).map { ChartPalette.index($0, paletteCount: 1, itemCount: 1) }, [0])
        XCTAssertEqual((0..<4).map { ChartPalette.index($0, paletteCount: 4, itemCount: 4) }, [0, 1, 2, 3])
        XCTAssertEqual((0..<3).map { ChartPalette.index($0, paletteCount: 3, itemCount: 3) }, [0, 1, 2])
    }

    func testPolarSlicesSortAndFormatShares() throws {
        let data = try XCTUnwrap(PolarChartData(chartInput(.pie, #"[{"k": "a", "v": 1}, {"k": "b", "v": 3}, {"k": "c", "v": 0}]"#, format: .percent)))
        XCTAssertEqual(data.slices.map(\.label.text), ["b", "a", "c"])
        XCTAssertEqual(data.slices.map(\.colourIndex), [0, 1, 2])
        let total = data.visibleTotal(hiding: [])
        XCTAssertEqual(data.legendValue(data.slices[0], total: total), "75.0%")
        XCTAssertEqual(data.tooltipValue(data.slices[1], total: total, locale: Locale(identifier: "en_US")), "25.0%")
        // The last visible slice can't be hidden.
        let hidden = data.toggling(.init("b"), in: data.toggling(.init("a"), in: []))
        XCTAssertEqual(data.toggling(.init("c"), in: hidden), hidden)
    }

    func testPolarGeometryCoversTheTurnAndHitTests() throws {
        let data = try XCTUnwrap(PolarChartData(chartInput(.donut, #"[{"k": "a", "v": 1}, {"k": "b", "v": 1}]"#)))
        let geometry = PolarChartGeometry(donut: true, visible: data.slices)
        XCTAssertEqual(geometry.sectors.count, 2)
        XCTAssertEqual(geometry.sectors.last?.end ?? 0, PolarChartGeometry.turn, accuracy: 1e-9)
        // Right of centre is the first half; the hole hits nothing.
        XCTAssertEqual(geometry.hit(at: CGPoint(x: 180, y: 100), size: 200)?.slice.label.text, "a")
        XCTAssertEqual(geometry.hit(at: CGPoint(x: 20, y: 100), size: 200)?.slice.label.text, "b")
        XCTAssertNil(geometry.hit(at: CGPoint(x: 100, y: 100), size: 200))
    }
}

@MainActor
final class ChartDrawingTests: XCTestCase {
    func testABarChartDrawsItsPlotAndLegend() throws {
        let drawn = Drawn(#"""
        root = Col([Chart("bar", [{label: "Mon", visits: 4}, {label: "Tue", visits: 8}])], 0)
        """#, width: 390, height: 500)
        XCTAssertEqual(drawn.mounted["Chart"], 1)
        let frame = try drawn.frame(0)
        // The 296-point drawing area, then the legend.
        XCTAssertGreaterThan(frame.height, 296)
        XCTAssertLessThan(frame.height, 330)
        let text = try drawn.visibleText().joined(separator: " ")
        for word in ["Mon", "Tue", "visits"] { XCTAssert(text.contains(word), "\(word) in \(text)") }
        // A bar in the series colour somewhere in the plot.
        let theme = IntelligentTheme.light
        let colour = try swatch(ChartPalette.token(ChartPalette.index(0, paletteCount: 1, itemCount: 1), in: theme), over: .white)
        let found = try stride(from: frame.minY, to: frame.minY + 290, by: 4).contains { y in
            try stride(from: frame.minX, to: frame.maxX, by: 4).contains { x in
                try drawn.pixel(x, y).isClose(to: colour, within: 6)
            }
        }
        XCTAssert(found, "no bar painted")
    }

    func testAnExplicitHeightSetsTheChartsBox() throws {
        let drawn = Drawn(#"root = Col([Chart("line", [{x: "a", y: 1}, {x: "b", y: 2}], null, null, null, null, 150)], 0)"#,
                          width: 390, height: 400)
        XCTAssertEqual(try drawn.frame(0).height, 150)
    }

    func testAPieDrawsItsSlicesAndLegend() throws {
        let drawn = Drawn(#"""
        root = Col([Chart("pie", [{k: "Rent", v: 3}, {k: "Food", v: 1}], null, null, "percent")], 0)
        """#, width: 390, height: 600)
        let frame = try drawn.frame(0)
        let text = try drawn.visibleText().joined(separator: " ")
        XCTAssert(text.contains("Rent") && text.contains("75.0%"), text)
        let first = try swatch(IntelligentTheme.light.chart1, over: .white)
        // The plot is centred in the panel; its right half is the 75% slice.
        let size = min(300, frame.width / 2 - 10)
        let center = CGPoint(x: frame.minX + (frame.width - 20) / 4, y: frame.midY)
        let slice = try drawn.pixel(center.x + size * 0.3, center.y)
        // Swift Charts and a plain fill convert colours for the display separately: on a wide-gamut
        // display they read up to 9 apart, and the next slice colour is over 30 away.
        XCTAssert(slice.isClose(to: first, within: 16), "\(slice) for \(first)")
    }

    func testAChartWithNoRowsDrawsNothingAndTakesNoSpacing() throws {
        let drawn = Drawn(#"""
        root = Col([Title("A"), Chart("bar", []), Title("B")])
        """#, width: 390, height: 300)
        let a = try drawn.frame(0), b = try drawn.frame(2)
        let reference = Drawn(#"root = Col([Title("A"), Title("B")])"#, width: 390, height: 300)
        XCTAssertEqual(b.minY - a.maxY, try reference.frame(1).minY - reference.frame(0).maxY)
    }
}
#endif
