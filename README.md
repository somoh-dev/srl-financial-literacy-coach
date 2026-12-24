# Money Stories · The Bill Lab

![A story step with an interactive phone bill on the left and the chat with Bo on the right](docs/screenshots/story.png)

**Money Stories · The Bill Lab** is a web app that teaches financial literacy through interactive stories and an AI study coach, built as a school project. It is based on self-regulated learning (SRL): the coach helps learners reason for themselves instead of giving them the answer. The screen is split in two:

- **Left:** an interactive story where Alex and Sam talk about loans and credit cards, with clickable key terms and short quizzes.
- **Right:** Bo, an AI study coach (Google Gemini) that asks questions instead of giving answers, rates the learner's questions and tracks which terms they have mastered.

The coach follows the three phases of SRL: forethought, performance and self-reflection.

Built with React, Vite and Tailwind CSS. The only server code is one small function, [`api/coach.js`](api/coach.js), that keeps the Gemini API key out of the browser.

## Screenshots

| Quick guide on the first visit | Quiz with reflection |
|:---:|:---:|
| ![Practice ticket with Bo the fox](docs/screenshots/quick-guide.png) | ![A quiz where the learner explains the choice to Bo](docs/screenshots/quiz.png) |

**Module summary with learning curve**

![Summary with mastered terms, quiz results and learning curve](docs/screenshots/summary.png)

The screenshots show mock mode.

## Running the app

Requires [Node.js](https://nodejs.org) 22.13 or later.

```bash
git clone https://github.com/PersiskaPrinsen/srl-financial-literacy-coach.git
cd srl-financial-literacy-coach
npm install
npm run dev
```

Then open the address shown in the terminal, usually http://localhost:5173.

### Mock mode (no API key needed)

The app works right away without any setup. The coach then runs in mock mode, with simple rule-based replies instead of a real AI. The stories, quizzes, concept tracking and log export all work, but the Gemini button in the chat header is disabled.

### Real AI replies with Gemini (optional)

No API key is included in this repository, so you need your own:

1. Create a key in [Google AI Studio](https://aistudio.google.com/apikey).
2. Copy the example file: `cp .env.example .env`
3. Set `GEMINI_API_KEY` in `.env`. `GEMINI_MODEL` is optional.
4. Restart `npm run dev` and select **Gemini** in the chat header. The app always starts in mock mode, also after a reload.

The key is only read on the server: the browser sends its requests to `/api/coach`, which adds the key and forwards them to Gemini. `npm run dev` serves `/api/coach` itself, so no separate server is needed. `.env` is ignored by git. Never name the key `VITE_GEMINI_API_KEY`, because Vite puts every `VITE_` variable in the browser bundle.

If Gemini is busy (HTTP 500/503) or hits its per-minute limit (429), the request is tried once more after a short wait (5 seconds, or the delay Gemini asks for, up to 20 seconds). If it still fails, or the daily quota is used up, the app falls back to a mock reply and shows the reason in the chat.

## How it works

- The story is shown one step at a time with **Continue**. **Back** goes to earlier steps (earlier quizzes can only be looked at), and **Story so far** shows everything read so far.
- Some steps have a bill or document to play with (turn it over, tap a line, move a slider). Each finding adds a question from Bo to the chat without calling the AI, and is saved in the log.
- The concept badges and the question guide open from the tool row at the top. **Quick guide** opens a short practice ticket; it opens by itself on the first visit.
- At a quiz, Continue is locked. The app does not say whether the answer is right; the coach asks the learner to explain their choice, and Continue unlocks after that.
- Key terms go from grey (not explored) to yellow (explored) to green (mastered).
- Each message is rated as level 1 (asking for the answer), 2 (exploring a concept) or 3 (reasoning with the story's numbers).
- **Export Log (JSON)** downloads the session (messages, levels, quiz attempts, concept status).

## Content

All modules, key terms, dialogue, quizzes, the opening slip and the bill activities are in [`src/data/modules.js`](src/data/modules.js). The format is described at the top of that file. In development, mistakes in the file are logged as console warnings.

## Structure

```text
api/
└── coach.js                  server function: adds the API key, forwards to Gemini
src/
├── data/
│   ├── modules.js            learning content
│   └── validateModules.js    checks modules.js in development
├── services/
│   └── aiCoach.js            Gemini request, system prompt, mock mode
├── utils/
│   ├── learningProfile.js    summary of the learner's question levels
│   └── activityText.js       texts of the slider activities
├── components/
│   ├── TopDashboard.jsx      module tabs, tool row, concept badges
│   ├── LearningGuide.jsx     the three question levels
│   ├── StoryPanel.jsx        story, quizzes, Back/Continue, module summary
│   ├── BillActivity.jsx      bills and documents to play with
│   ├── QuickGuideModal.jsx   practice ticket shown on the first visit
│   ├── LearningCurve.jsx     chart in the module summary
│   ├── ChatPanel.jsx         chat with Bo and log export
│   └── CharacterAvatar.jsx   SVG avatars
├── assets/                   pictures (Bo, phone, card)
├── styles/                   the Bill Lab design, imported by index.css
└── App.jsx                   shared state
```
