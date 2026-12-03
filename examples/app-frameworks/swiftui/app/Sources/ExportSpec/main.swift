// Prints the spec of the library the app draws with, for the backend's prompt:
//   swift run ExportSpec > ../backend/openui-spec.json
import OpenUI
import OpenUIIntelligentUI

print(IntelligentUI.library.specJSON)
