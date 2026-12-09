# Browser refactoring baseline

The clean Linux [GitHub Actions run](https://github.com/lordyestalani/reviewie-app/actions/runs/48383979717) at 281ffab5b35616514e3812b6fab62409ee5c2f7e passed 123 unit tests and 72 Chromium tests. The historical measurement is intentionally skipped. The run used the pinned Node and Playwright releases and launched the actual Vite app over loopback HTTP. Provider replies were simulated. The hosted-style demo case serves the built frontend and scoped Worker routes locally.

The browser suite covers interrupted generation and resume, delayed writes and navigation, edits during feedback, late replies after deletion, and conflicts between tabs. It also exercises inline PDF migration, citations after rename, backups, and quiz progress across reload. Keep these cases during app refactoring.

Run the suite with npm run test:browser. When the default port 4173 is busy, set REVIEWIE_E2E_PORT to an available port. Playwright then starts its own Vite server on that port and refuses to reuse another listener. For example, in PowerShell set $env:REVIEWIE_E2E_PORT = '43972' before starting the suite.

On Windows with Node 24.20.0 and Playwright 1.65.1, the isolated HTTP port passed five targeted characterization tests covering stale tabs, edits during feedback, deletion during generation, navigation during a pending save, and stopping an in-flight image request. The full Linux run above is the suite baseline.
