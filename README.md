# Reading OS demo

Try a reading goal, compare books, save a passage and turn an idea into a small action. This mobile web demo uses **synthetic accounts and prewritten answers**. It runs locally without account setup, API keys or a database.

## Run locally

Use Node.js 24.12 or newer and npm. From the project directory, run

```sh
npm install --ignore-scripts --no-fund --no-audit
npm run typecheck
npm run build
npm run preview -- --host 127.0.0.1
```

Open the loopback address Vite prints. For development, use `npm run dev -- --host 127.0.0.1`. Both scripts select demo mode explicitly. Direct dependency versions are pinned. Transitive dependencies can vary between installs.

## Try it

1. Open **Goals** to add another learning goal and choose which one appears on **Today**. In **Roadmap**, look for books on Python, then save one to **Library**.
2. In **Settings → Demo scenario**, choose **Reader · Sample text**. Open the book on **Today**. In **Paragraph 1 tools**, save your place and choose **Explain**. Select Hindi and press **Explain this paragraph**.
3. In **Practice**, write a made-up note. Test your recall, then open **Insights** to find your note. Use **Actions** to plan a small next step.
4. Try **Account B · JavaScript** in Settings, then switch back. Use **Sign out of demo** to clear demo records in this tab.

## What is simulated

- There is no real sign-in, server, cloud sync, audio, payment or live AI service. Reader labels such as “Generated explanation” describe a simulated result. Every answer is prewritten and marked in the demo. No provider is called.
- Catalogue checks use sample responses. Book metadata and publisher links illustrate choices. Availability, price and access rights are unverified. Following an external link leaves the demo.
- Use invented information only. Scenario records use browser session storage. A reload in the same tab can restore them. Demo exports are local downloads and persist separately. No private books, account details or personal notes are needed. The offline screen is a notice only.

## Sample and attribution

The Reader contains one original English paragraph from chapter XI of Arnold Bennett’s *How to Live on 24 Hours a Day*, beginning “The second suggestion is to think as well as to read.” The [plain-text source is eBook 2274](https://www.gutenberg.org/ebooks/2274). Bennett died in 1931. The original work entered the public domain in India after 1991 under [section 22 of the Copyright Act](https://www.ipindia.gov.in/acts/copyright-act-1957/section-22). Check the rules in your jurisdiction. No modern edition, cover or recording is included. The explanations and Hindi translation are new demo examples.

See [third-party notices](THIRD_PARTY_NOTICES.md) for dependency licenses.
