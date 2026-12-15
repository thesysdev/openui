import Testing
@_spi(OpenUIApp) @testable import OpenUILang

struct ElementAddressTests {
    private func node(_ name: String, _ props: [(String, PropValue)] = []) -> ElementNode {
        ElementNode(typeName: name, props: PropObject(props), statementId: nil, componentId: nil,
                    partial: false, hasDynamicProps: false)
    }

    @Test func addressedChildren() throws {
        let leaf = node("Leaf")
        let group = node("Group", [("footer", .record([("slot", .element(leaf))]))])
        let root = node("Root", [
            ("children", .list([.null, .list([.element(group)])])),
            ("items", .list([.record([("button", .element(leaf))])])),
            ("prop.with.dots", .element(leaf))
        ])
        let groupAddress = ElementAddress([.init(prop: "children", path: [1, 0], type: "Group")])
        #expect(groupAddress.isPositional)
        #expect(!ElementAddress.root.isPositional)
        #expect(root.element(at: .root) === root)
        #expect(root.element(at: groupAddress) === group)
        #expect(root.element(at: groupAddress.appending(.init(prop: "footer.slot", path: [], type: "Leaf"))) === leaf)
        #expect(root.element(at: .init([.init(prop: "items[0].button", path: [], type: "Leaf")])) === leaf)
        #expect(root.element(at: .init([.init(prop: "prop.with.dots", path: [], type: "Leaf")])) === leaf)
        #expect(root.element(at: .init([.init(prop: "children", path: [1, 0], type: "Other")])) == nil)
        #expect(root.element(at: .init([.init(prop: "children", path: [-1], type: "Group")])) == nil)
        let all = root.addressedElements()
        #expect(all.count == 5)
        for (address, node) in all { #expect(root.element(at: address) === node) }
    }

    @Test func literalSlotsAndLoopPositions() throws {
        let library = try Library(json: LangText(libraryJSON))
        let result = library.parse(#"""
        $items = ["one", "two"]
        root = Stack([Input($items[0]), @Each($items, item, Input(item))])
        """#)
        let root = try #require(result.evaluateRoot(EvaluationContext(state: result.stateDeclarations)))
        let steps = root.addressedElements().compactMap { $0.address.steps.last }
        #expect(steps.map(\.path) == [[0], [1, 0], [1, 1]])
        #expect(steps.map(\.isPositional) == [false, true, true])
        for step in steps {
            #expect(root.addressStep(prop: step.prop, path: step.path, type: step.type) == step)
        }
    }

    @Test func fixedSlotsInsideAConditionalComponent() throws {
        let library = try Library(json: LangText(libraryJSON))
        let result = library.parse(#"""
        $pick = null
        group = Stack([Input("first"), Input("second")])
        root = Stack([$auto == $pick ? group : Stack([])])
        """#)
        #expect(result.explicitStateKeys == ["$pick"])
        #expect(result.stateDeclarations["$auto"] == .null)
        let root = try #require(result.evaluateRoot(EvaluationContext(state: result.stateDeclarations)))
        let inputs = root.addressedElements().filter { $0.element.typeName == "Input" }
        #expect(inputs.count == 2)
        #expect(inputs.allSatisfy { !$0.address.isPositional })
    }

    @Test func actionPathsAndPressTransport() throws {
        let first = ActionPlan(steps: [.reset(targets: ["$n"])])
        let second = ActionPlan(steps: first.steps)
        let nested = PropValue.record([("on.tap", PropValue(.action(second)))])
        let root = node("Card", [("items", .list([PropValue(.action(first)), nested]))])
        let path: [ValuePathStep] = [.key("items"), .index(1), .key("on.tap")]
        #expect(root.path(ofAction: second) == path)
        #expect(root.action(at: path)?.identity === second.identity)
        #expect(root.action(at: [.key("items"), .index(-1)]) == nil)
        #expect(root.path(ofAction: ActionPlan(steps: [])) == nil)
        let kinds: [PressRequest.Kind] = [
            .action(label: "Tap", plan: path, validateForm: true, itemContext: "{}", formName: nil),
            .write(prop: "checked", key: "check", formName: "list", value: "true", shown: "false")
        ]
        let address = ElementAddress([.init(prop: "children", path: [2], type: "Card", isPositional: false)])
        for kind in kinds {
            let request = PressRequest(address: address, kind: kind)
            let decoded = try PressRequest(encoded: request.encoded)
            #expect(decoded == request)
            #expect(decoded.encoded == request.encoded)
            #expect(!decoded.address.isPositional)
        }
        #expect(throws: (any Error).self) { try PressRequest(encoded: "{}") }
    }
}
