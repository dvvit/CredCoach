# Project Presentation
https://docs.google.com/presentation/d/1u0l7gSzzfsIonCubjNd3J5_9AOmVvfDG/edit?usp=sharing&ouid=104966901529772603338&rtpof=true&sd=true

# Deployed Link 
https://cred-coach.vercel.app

# CredCoach

A credit score coach that answers: **what should I pay, how much, and by when?**

## Run it
Needs Node 22 or newer.

    npm install
    npm run dev      # builds the UI and serves everything on http://localhost:3000
    npm test

Deploying (for example as a Node web service on Render): build command
`npm install && npm run build`, start command `npm start`.

## What is different
1. **Reporting day planner.** RBI's credit information reporting directions, as amended from 1 July 2026, have lenders report as on the 9th, 16th, 23rd and month end (the 9th, 16th and 23rd files carry changed accounts). The app targets those dates and splits your cash across cards, worst utilisation first.
2. **Score to rupees.** Shows what a better score could mean for home loan EMI and interest.
3. **Error to complaint letter.** Turns a flagged report entry into a ready letter.
4. **My plan:** ranked recommendations with a suggested payment amount.
5. **Chat helper** that answers using your numbers.
6. **Goal roadmap** toward a target score.
7. **Before I buy:** which card to use for a purchase.
8. **Your own details**, kept in the browser.
9. **Automatic report check** for duplicate, unknown, closed-but-active and wrongly late entries (manual entry or CSV).
10. **Debt planner:** highest interest first compared with smallest balance first.
11. **Due date reminders** with a monthly calendar file and browser notification test.

## How it works
React (Vite) front end, Express API, pure scoring functions in `server/engine.js`, tests with `node:test`.
`GET /api/profiles` returns demo users. `POST /api/chat` answers questions. `POST /api/analyse` validates a profile and returns score, plan, recommendations, loan impact and letters. The server stores nothing; the browser keeps your details.

## Chat helper
Works out of the box with built-in, keyword-based answers. To use Claude instead, set `CREDCOACH_AI_KEY` to an Anthropic API key (paid) before starting; `CREDCOACH_AI_MODEL` is optional. In that mode the question and a summary of the profile numbers are sent to Anthropic. Never commit the key.

## Limits
- Report checks compare the report with what you tell them. PDF reports are not read.
- The debt planner assumes monthly interest, fixed minimums and no new spending.
- Reminders while the app is closed need the calendar file. Sample data is made up.
- Data is made up. There is no bureau connection.
- The score model and its weights are my own assumptions. Bureaus do not publish their formulas.
- The projection assumes late payments lose weight over time. Real reports keep the history longer.
- Home loan rates are examples, not offers.
- How quickly a lender and bureau reflect a payment varies.

## Next steps
Consented bureau data, reminders before each reporting date, accounts and a database, lender rate feeds.

Reference: https://www.rbi.org.in/scripts/BS_ViewMasDirections.aspx?id=13154
