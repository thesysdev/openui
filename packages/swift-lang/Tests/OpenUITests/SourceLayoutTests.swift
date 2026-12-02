// Checks on this package's own files: only Lang/
// imports the parser, the runtime names no built-in component, and public declarations live in
// the API files.
#if os(macOS)
import Foundation
import XCTest

final class SourceLayoutTests: XCTestCase {
    /// The package root, from this file (Tests/OpenUITests).
    let package = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()

    func swiftFiles(_ dir: URL) -> [String] {
        FileManager.default.enumerator(atPath: dir.path)!.compactMap { $0 as? String }.filter { $0.hasSuffix(".swift") }
    }

    func testOnlyLangImportsTheParserAndRuntimeHasNoSwiftUI() throws {
        let root = package.appendingPathComponent("Sources/OpenUI")
        for f in swiftFiles(root) {
            let text = try String(contentsOf: root.appendingPathComponent(f), encoding: .utf8)
            if text.contains("import OpenUILang") { XCTAssertTrue(f.hasPrefix("Lang/"), f) }
            if f.hasPrefix("Runtime/") { XCTAssertFalse(text.contains("import SwiftUI"), f) }
        }
    }

    /// The runtime names no built-in component: they all live in the component libraries.
    func testRuntimeNamesNoBuiltInComponent() throws {
        let root = package.appendingPathComponent("Sources/OpenUI")
        let docExamples: Set<String> = ["API/Typed/TypedComponent.swift", "API/OpenUILibrary.swift", "API/OpenUIEmpty.swift"]
        for f in swiftFiles(root) where !docExamples.contains(f) {
            let text = try String(contentsOf: root.appendingPathComponent(f), encoding: .utf8)
            for name in Self.builtInNames { XCTAssertFalse(text.contains("\"\(name)\""), "\(name) named in \(f)") }
        }
    }

    func testPublicDeclarationsLiveInTheApiFiles() throws {
        let root = package.appendingPathComponent("Sources/OpenUI")
        // Plus the helpers OpenUI makes public for component libraries (layout, markdown, metrics,
        // the field-label and stretch environment values).
        let allowed = ["Lang/LangTypes.swift", "Lang/ValueBridge.swift", "Theme/OpenUITheme.swift", "Theme/ThemeFonts.swift",
                       "Views/Flex/FlexBox.swift", "Views/Flex/FlowLayout.swift", "Views/Flex/ColumnLayout.swift",
                       "Views/Flex/MinContent.swift", "Views/Markdown/MarkdownText.swift", "Views/ChildList.swift", "Views/NodeHost.swift"]
        for f in swiftFiles(root) {
            let text = try String(contentsOf: root.appendingPathComponent(f), encoding: .utf8)
            let hasPublic = text.split(separator: "\n").contains { $0.trimmingCharacters(in: .whitespaces).hasPrefix("public ") }
            if hasPublic { XCTAssertTrue(f.hasPrefix("API/") || allowed.contains(f), "public declaration in \(f)") }
        }
    }

    /// The built-in component names (react-ui's openuiLibrary).
    static let builtInNames = [
        "Card", "CardHeader", "TextContent", "MarkDownRenderer", "Callout", "TextCallout", "Image", "ImageBlock", "ImageGallery",
        "CodeBlock", "InlineHeader", "Table", "Col", "EditableTable", "BarChart", "LineChart", "AreaChart", "RadarChart",
        "HorizontalBarChart", "Series", "PieChart", "RadialChart", "SingleStackedBarChart", "Slice", "ScatterChart", "ScatterSeries",
        "Point", "Form", "FormControl", "Label", "Input", "TextArea", "Select", "SelectItem", "DatePicker", "Slider", "CheckBoxGroup",
        "CheckBoxItem", "RadioGroup", "RadioItem", "SwitchGroup", "SwitchItem", "ChipItem", "Chips", "OptionCard", "OptionCards",
        "Button", "Buttons", "IconButton", "Stack", "Tabs", "TabItem", "Accordion", "AccordionItem", "Steps", "StepsItem", "Carousel",
        "Separator", "TagBlock", "Tag", "Icon", "EntityList", "ListBlock", "ListItem", "Text", "BoldText", "IconText", "ImageText",
        "ImageTextLarge", "MetricIndicatorInline", "MetricIndicatorWithStrikethrough", "SnippetCardItem", "SnippetCardBlock",
        "OverviewCardItem", "OverviewCardBlock", "ContextCardItem", "ContextCardBlock", "CompositeCardItem", "CompositeCardBlock",
        "VisualCardItem", "VisualCardBlock", "Modal",
    ]
}
#endif
