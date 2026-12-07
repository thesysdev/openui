# OpenUI Jetpack Compose Example

Work in progress. An Android "Orders" chat app that draws the model's streamed OpenUI Lang with the
[Intelligent UI library for Compose](../../../packages/libraries/intelligent-ui-kotlin), on
[OpenUI for Jetpack Compose](../../../packages/kotlin-lang), with a small Next.js backend.

```bash
# The backend (http://localhost:3000/api/chat)
cd backend
pnpm install --ignore-workspace
cp env.example .env.local   # then set THESYS_API_KEY=sk-th-...
pnpm dev

# The app, on an emulator (it reaches the backend at http://10.0.2.2:3000)
cd android-app
./gradlew :app:installDebug

# The tests, and the spec export the backend's prompt is built from
./gradlew :app:testDebugUnitTest   # SpecDriftTest fails if backend/openui-spec.json is out of date
./gradlew :app:openuiExportSpec    # writes backend/openui-spec.json: rerun after changing a component or tool
```
