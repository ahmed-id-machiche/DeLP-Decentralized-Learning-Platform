# DeLP classroom demo

Open http://127.0.0.1:8080 and select **Learning hub**.

## Three-minute walkthrough

1. Search for “gas”, save Wallet essentials with the star, then clear the search and choose Saved. Open a lesson, try a wrong answer and then answer correctly. Each lesson awards 10 XP once. Finish three lessons to unlock a track badge. Write a note, refresh and export the study notes.
2. Open **Quiz** and choose **Practice without wallet**. Submit the four answers and return to **Learning hub** to show the latest score. The last five scores, bookmarks, XP, notes and creator titles and descriptions use browser storage shared by people using that browser profile.
3. Open **Funding**. Start with three contributions versus one. The equal-fee weights are 9 and 1, giving a 90/10 split. Move both sliders to three and explain the 50/50 result. This illustration makes no transactions. The contract uses integer arithmetic and can also handle unequal base amounts.
4. Open **Explorer** and refresh. Search for a course or enter a learner address. Explain why a past issuance event alone is insufficient. The verifier checks transfers and current token ownership so a burned certificate no longer verifies. Issued counts are historical.
5. For a wallet demonstration use **Creator** to publish a course, **Student** to enroll from a different wallet with test ETH and DeLT, then **Creator** to mark the learner passed and issue a certificate. Check the result in **Explorer**. Local lesson badges do not grant blockchain credentials.

## Optional sample records

With the servers running and an empty Hardhat catalog, run this from BlockChanie in PowerShell.

```powershell
node delp-front/test/demo.cjs
```

This writes three sample course records, two enrollments, a 1 DeLT donation and one certificate on the local chain using Hardhat accounts 0 and 1. It prints the learner address to paste into Explorer. These records use placeholder content hashes. The script refuses a nonempty catalog. Restarting the local chain loses all chain data, including test balances. Restarting the web server clears in-memory course quizzes and their server-side results.

## Restart after closing the servers

Use Node 24 with the existing DeLP dependencies. From BlockChanie in the first terminal run

```powershell
Set-Location DeLP
.\node_modules\.bin\hardhat.cmd node --no-deploy --hostname 127.0.0.1
```

In a second terminal from BlockChanie run the following on the fresh node. Deploy in this order to match the frontend addresses.

```powershell
Set-Location DeLP
.\node_modules\.bin\hardhat.cmd run scripts/deploy.js --network localhost
.\node_modules\.bin\hardhat.cmd deploy --tags coursequiz --network localhost
.\node_modules\.bin\hardhat.cmd run scripts/deploy-integrity.js --network localhost
node ../delp-front/servec.js
```

## Quiz submission receipts

The deployment script records the local registry address in DeLP/.cache/quiz-integrity.json.
Run it after deploying the course contract and before starting the web server.
With the sample records loaded, publish a quiz for course 1 using Hardhat account 0.
Switch to account 1, open course 1 in Quiz, sign the answers and confirm the transaction.
Download the receipt before switching wallets or taking another quiz.
To verify later, paste the JSON into **Private receipt** and select **Check receipt**.
Change one answer from 0 to 1 or 2 to demonstrate a mismatch.

Each receipt contains private answers and a random salt. Keep it private. The local grader
receives these values and checks the on-chain digest before scoring. The proof establishes
what the wallet recorded, not the grade or whether the server accepted the attempt.
Restarting Hardhat loses the proof records. Practice mode never records a proof.

## Automated checks

With both services running, execute from BlockChanie in PowerShell. The test reads the running chain, then performs the sample transactions and burn on a separate in-memory Hardhat network.

```powershell
npm.cmd install --prefix "$env:TEMP\delp-dom-tests" --ignore-scripts jsdom@26
$env:NODE_PATH="$env:TEMP\delp-dom-tests\node_modules"
node delp-front/test/studio.cjs
```
