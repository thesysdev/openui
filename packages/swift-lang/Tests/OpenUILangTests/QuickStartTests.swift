// The README's OpenUILang quick start, run against a two-component library
// (Stack and Input from the OpenUI conformance library).
import OpenUILang
import Testing

let libraryJSON = ##"{"root":"Stack","components":{"Stack":{"signature":"Stack(children: any[], direction?: \"row\" | \"column\", gap?: \"none\" | \"xs\" | \"s\" | \"m\" | \"l\" | \"xl\" | \"2xl\", align?: \"start\" | \"center\" | \"end\" | \"stretch\" | \"baseline\", justify?: \"start\" | \"center\" | \"end\" | \"between\" | \"around\" | \"evenly\", wrap?: boolean)","description":"Flex container. direction: \"row\"|\"column\" (default \"column\"). gap: \"none\"|\"xs\"|\"s\"|\"m\"|\"l\"|\"xl\"|\"2xl\" (default \"m\"). align: \"start\"|\"center\"|\"end\"|\"stretch\"|\"baseline\". justify: \"start\"|\"center\"|\"end\"|\"between\"|\"around\"|\"evenly\"."},"Input":{"signature":"Input(name: string, placeholder?: string, type?: \"text\" | \"email\" | \"password\" | \"number\" | \"url\", rules?: {required?: boolean, email?: boolean, url?: boolean, numeric?: boolean, min?: number, max?: number, minLength?: number, maxLength?: number, pattern?: string}, value?: $binding<string>)","description":""}},"schema":{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object","properties":{"Stack":{"$ref":"#/$defs/Stack"},"Input":{"$ref":"#/$defs/Input"}},"additionalProperties":false,"$defs":{"Stack":{"type":"object","properties":{"children":{"type":"array","items":{}},"direction":{"type":"string","enum":["row","column"]},"gap":{"type":"string","enum":["none","xs","s","m","l","xl","2xl"]},"align":{"type":"string","enum":["start","center","end","stretch","baseline"]},"justify":{"type":"string","enum":["start","center","end","between","around","evenly"]},"wrap":{"type":"boolean"}},"required":["children"],"additionalProperties":false,"id":"Stack","description":"Flex container. direction: \"row\"|\"column\" (default \"column\"). gap: \"none\"|\"xs\"|\"s\"|\"m\"|\"l\"|\"xl\"|\"2xl\" (default \"m\"). align: \"start\"|\"center\"|\"end\"|\"stretch\"|\"baseline\". justify: \"start\"|\"center\"|\"end\"|\"between\"|\"around\"|\"evenly\"."},"Input":{"type":"object","properties":{"name":{"type":"string"},"placeholder":{"type":"string"},"type":{"type":"string","enum":["text","email","password","number","url"]},"rules":{"type":"object","properties":{"required":{"type":"boolean"},"email":{"type":"boolean"},"url":{"type":"boolean"},"numeric":{"type":"boolean"},"min":{"type":"number"},"max":{"type":"number"},"minLength":{"type":"number"},"maxLength":{"type":"number"},"pattern":{"type":"string"}},"additionalProperties":false},"value":{"type":"string"}},"required":["name"],"additionalProperties":false,"id":"Input"}}}}"##

@Test func quickStartParsesBindsAndMerges() throws {
    let library = try Library(json: LangText(libraryJSON), functions: [
        "Upper": LibraryFunction { args in PropValue(.string(LangText((args["text"]?.toJSString().string ?? "").uppercased()))) },
    ])
    #expect(library.rootName == "Stack")

    var stream = library.stream()
    _ = stream.push("$name = \"\"\nroot = Stack([Input(\"name\", \"Your name\", \"text\", {}, $name)])\n")
    let result = stream.finish()

    var store = Store()
    store.initialize(defaults: result.stateDeclarations, persisted: .empty)
    let ctx = EvaluationContext(state: store.snapshot, reportError: { error in Issue.record("\(error.message)") })
    let tree = try #require(result.evaluateRoot(ctx))
    #expect(tree.typeName == "Stack")

    guard case .array(let children)? = tree.props["children"]?.kind, case .element(let input)? = children.items.first?.kind,
          let valueProp = input.props["value"], case .binding(let binding) = valueProp.kind else {
        Issue.record("Input(..., $name) did not evaluate to an element with a binding value prop")
        return
    }
    #expect(input.typeName == "Input")
    store.set(binding.target, result.setValue(binding, to: PropValue(.string("Ada")), ctx))

    let merged = mergeStatements(LangText("root = Stack([a])\na = Input(\"x\")\n"), LangText("a = Input(\"y\")\n"))
    #expect(merged.string.contains("Input(\"y\")"))
    #expect(!merged.string.contains("Input(\"x\")"))

    // As the README writes it, with Strings.
    let currentSource = "root = Stack([a])\na = Input(\"x\")\n", patch = "a = Input(\"y\")\n"
    let mergedText: String = mergeStatements(LangText(currentSource), LangText(patch)).string
    #expect(mergedText == merged.string)
}
