# SwiftUI

An "Orders" chat for iPhone and Mac in SwiftUI, whose answers are drawn by OpenUI's Intelligent UI
library. Work in progress: the full README comes with the finished example.

- `app/`: the Xcode project (`OrdersChat.xcodeproj`), one app target for iPhone (iOS 17) and Mac
  (macOS 14), depending on `https://github.com/thesysdev/openui` from 1.3.0. Build with Xcode 27;
  command-line builds need `-skipMacroValidation`.
- `backend/`: the Next.js chat route (`pnpm install --ignore-workspace`, then `pnpm dev`). Copy
  `env.example` to `.env.local` and set `THESYS_API_KEY`.
- `backend/openui-spec.json` is the app library's spec. The `OrdersChatSpecTests` test fails when it
  is stale; to write it again, run
  `TEST_RUNNER_OPENUI_UPDATE_SPEC=1 xcodebuild test -project OrdersChat.xcodeproj -scheme OrdersChat -destination 'platform=macOS' -skipMacroValidation -only-testing:OrdersChatSpecTests`
  in `app/` and commit the file.

The app talks to `http://localhost:3000/api/chat`; set `BACKEND_URL` in the scheme's environment to
use another address.
