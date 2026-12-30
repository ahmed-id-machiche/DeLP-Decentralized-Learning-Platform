# DeLP classroom demo

Open http://127.0.0.1:8080 and select **Learning hub**.

## Three-minute walkthrough

1. Search for “gas”, save Wallet essentials with the star, then clear the search and choose Saved. Open a lesson, try a wrong answer and then answer correctly. Each lesson awards 10 XP once. Finish three lessons to unlock a track badge. Write a note, refresh and export the study notes.
2. Open **Quiz** and choose **Practice without wallet**. Submit the four answers and return to **Learning hub** to show the latest score. The last five scores, bookmarks, XP, notes and creator titles and descriptions use browser storage shared by people using that browser profile.
3. Open **Funding**. Start with three contributions versus one. The equal-fee weights are 9 and 1, giving a 90/10 split. Move both sliders to three and explain the 50/50 result. This illustration makes no transactions. The contract uses integer arithmetic and can also handle unequal base amounts.
4. Open **Explorer** and refresh. Search for a course or enter a learner address. Explain why a past issuance event alone is insufficient. The verifier checks transfers and current token ownership so a burned certificate no longer verifies, and it shows revoked certificates with their date and reason. Issued counts are historical.
5. For a wallet demonstration use **Creator** to publish a course, **Student** to enroll from a different wallet with test ETH and DeLT, then **Quiz** to publish a quiz as the creator and pass it as the student. The student selects **Record result on-chain**. Only then can **Creator** mark the learner passed and select **Issue certificate**, which sends an offer. The student accepts it in **Student**. Check the result in **Explorer**. Local lesson badges do not grant blockchain credentials.

## Optional sample records

With the servers running and an empty Hardhat catalog, run this from BlockChanie in PowerShell.

```powershell
node delp-front/test/demo.cjs
```

The script publishes quizzes for courses 0 and 2 on the web server, passes them as the learner and records the signed results before the courses are marked as passed. This writes four sample course records, three enrollments, a 1 DeLT donation, two quiz proofs, two quiz results and two certificate offers that the learner accepts. The certificate for course 0 stays valid. The one for course 2 is revoked. Course 1 requires course 0, which the learner completed before enrolling. Course 3 requires courses 0 and 2, so **List of courses** in **Student** shows the learner one Completed and one Missing prerequisite. Everything is on the local chain using Hardhat accounts 0 and 1. It prints the learner address to paste into Explorer. These records use placeholder content hashes. The script refuses a nonempty catalog. Restarting the local chain loses all chain data, including test balances. Restarting the web server clears in-memory course quizzes and their server-side results.

## Certificate rewards and verified ratings

Use a fresh deployment of the updated contracts and restart the web server. Restarting Hardhat clears local chain data. The four optional sample courses above give account 1 a valid certificate for course 0 and a revoked certificate for course 2.

1. Connect Hardhat account 0 in **Funding**. Under **Fund certificate rewards**, enter course ID 0 and 2 DeLT. Approve the allowance if prompted, then confirm funding. Any wallet can contribute whole DeLT. Contributions stay in that course's pool until claimed, separately from matching funds.
2. Switch to account 1 and open **Student → My enrolled courses**. Claim 1 DeLT for course 0. Choose a rating from 1 to 5 stars and publish it. Each action requires its own confirmation. A rating does not require a funded pool.
3. Refresh **Explorer**. Course 0 now shows the average, number of ratings and 1 DeLT remaining. Course 2 has no claim or rating controls for the revoked certificate.

Only a wallet holding a valid certificate can claim or rate. Both actions are permanent and limited to once per wallet per course. Burning or revocation blocks future actions. It leaves earlier payments and ratings intact. A replacement certificate does not reset either limit.

## Restart after closing the servers

The first time only, create the test key that signs quiz results. From BlockChanie run

```powershell
Set-Location DeLP
if (!(Test-Path .env)) { node -e "require('node:fs').writeFileSync('.env','QUIZ_SIGNER_PRIVATE_KEY='+require('ethers').Wallet.createRandom().privateKey)" }
```

Git ignores DeLP/.env. Never share it. DeLP/.env.example lists the setting without a value.

Use Node 24 with the existing DeLP dependencies. From BlockChanie in the first terminal run

```powershell
Set-Location DeLP
.\node_modules\.bin\hardhat.cmd node --no-deploy --hostname 127.0.0.1
```

In a second terminal from BlockChanie run the following on the fresh node. Deploy in this order to match the frontend addresses.

```powershell
Set-Location DeLP
.\node_modules\.bin\hardhat.cmd run scripts/deploy.js --network localhost
.\node_modules\.bin\hardhat.cmd deploy --tags coursequiz --network localhost --reset
.\node_modules\.bin\hardhat.cmd run scripts/deploy-integrity.js --network localhost
node ../delp-front/servec.js
```

scripts/deploy.js also authorizes the address of the key in DeLP/.env as the quiz signer. The web server signs with the same key. After changing the key, restart the chain and repeat every step above.

## Mandatory quiz results

1. The student submits answers. The server checks the QuizIntegrity proof and calculates the score.
2. For a score of at least 70%, the student selects **Record result on-chain** and confirms in MetaMask. The server signs the student, course, quiz version, attempt, score and a 15 minute expiration with EIP-712.
3. CourseManagement checks the signature and records the pass. It refuses a changed, expired or reused result, a score below 70 and results of another student or course.
4. The creator can now use **Mark course as passed**. Without a recorded result, both the website and the contract refuse.

The server remains trusted for grading, and the contract owner chooses the signer. If the page is closed before step 2, open the course quiz again to find the button. Restarting the web server clears unrecorded results, so the student must retake the quiz. Recorded results stay on-chain.

## Course prerequisites

1. In **Creator**, select **My added courses**, open **Edit prerequisites** under a course and choose up to 5 earlier courses. Only the course creator can change them. The first course cannot have any.
2. In **Student**, **List of courses** marks each prerequisite Completed or Missing. A missing one blocks **Enroll in course** before MetaMask opens. The contract refuses too, before any payment.
3. A prerequisite counts when the student is Passed or Certified. If its certificate was revoked, it counts again only after the student accepts a new one.
4. Changing prerequisites does not affect students who are already enrolled.

## Certificate consent

1. After a recorded quiz and **Mark course as passed**, the creator selects **Issue certificate**. This sends an offer and creates no token.
2. The student opens **Student** and selects **Accept** or **Decline** under **Certificates waiting for your answer**.
3. Accepting creates the certificate once and sets the status to Certified. Declining creates nothing, and the creator can send a new offer.
4. **Creator** lists each offer as Pending, Accepted or Declined under **Certificate offers**.

**Get certificate** in the course list accepts a pending offer too. It cannot create a certificate without one or after a refusal. The student cannot undo an acceptance.

## Certificate revocation

1. The creator opens **Creator**, chooses a reason under **Issued certificates**, selects **Revoke** and confirms. Only the course creator can do this, once per certificate.
2. The token is not destroyed. The contract keeps the date and reason, even if the student burns the token.
3. **Student**, **Explorer** and old QR links show Valid or Revoked with the date and reason.
4. The student returns to Passed. The creator can select **Issue certificate** again, and the student must accept the new offer. The old certificate stays revoked.

Reasons come from a fixed list in the contract, so no personal data can be written on-chain. The list is Issued by mistake, Incorrect certificate details, Course requirements not met, Replaced by a new certificate and Other.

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

The contract and certificate tests need no running service.

```powershell
Set-Location DeLP
.\node_modules\.bin\hardhat.cmd test
node --test ../delp-front/test/certificate.cjs ../delp-front/test/revocation.cjs
```
