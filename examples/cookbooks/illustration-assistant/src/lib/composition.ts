// The composition worked example, on its own so it can be unit-tested by
// rendering it against the real library (src/lib/__tests__) without pulling
// in the generated-JSON imports that prompt.ts carries.

// The shape the demo teaches: one composed answer built around TWO CARDS —
// the illustration card and the evidence card — with the illustration and
// the figures both arriving from Query() calls, mid-stream, as typed nodes.
export const compositionExample = `root = Col([head, lead, facts, illustrationCard, divider, evidenceHead, evidenceCard, offer])
head = Title("Kangaroos outnumber people", "2xl")
lead = Text("Australia has more kangaroos than Australians. The count swings with rainfall, so the gap opens in good years and closes in drought.", "lg")
facts = Row([Badge("Hops 8 m in one bound"), Badge("Two species roam"), Badge(pop.animal + ", counted by aerial survey", "info")], 2)
illustrationCard = Card([Col([Image(kangaroo.url, kangaroo.alt, 1.6), Text("A red kangaroo stands about 1.5 m tall and covers 8 m in a single hop.", "md")], 3)], "soft")
divider = Divider()
evidenceHead = Title("The count against the people", "md")
kangarooFigure = Col([Title(@Format(pop.animalMillions, "number") + "M", "2xl"), Caption("Kangaroos, " + pop.year), Text("Counted where the wool trade matters. A wool animal, too.", "sm", "muted")], 1)
peopleFigure = Col([Title(@Format(pop.peopleMillions, "number") + "M", "2xl"), Caption("People, " + pop.year), Text("Australian resident population.", "sm", "muted")], 1)
register = Grid([kangarooFigure, peopleFigure], 2)
shares = [{who: pop.animal, count: pop.animalMillions}, {who: "People", count: pop.peopleMillions}]
share = Chart("donut", shares, "who", ["count"], "percent")
source = Caption("Source: " + pop.source + ".")
evidenceCard = Card([Col([register, share, source], 3)], "soft")
offer = Text("Want the same comparison for New Zealand?", "sm", "muted")
kangaroo = Query("illustrate", {prompt: "a red kangaroo standing in dry grassland, late afternoon"}, {url: "", alt: ""})
pop = Query("animalPopulation", {country: "australia"}, {country: "", animal: "", animalMillions: 0, peopleMillions: 0, perPerson: 0, peakMillions: 0, peakYear: 0, year: 0, source: ""})`;
