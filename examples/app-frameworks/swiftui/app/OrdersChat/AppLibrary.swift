import OpenUI
import OpenUIIntelligentUI

/// The library the model writes for, and the one the backend's `openui-spec.json` is exported
/// from: Intelligent UI's components and functions, as published.
enum AppLibrary {
    static let library: OpenUILibrary = IntelligentUI.library
}
