# Festive Feud

A Christmas survey show for the living room. The TV is the board. One phone is the host remote and the only screen that shows the answers.

Open the board: <https://walterfarrar.github.io/FestiveFeud/>

## Play

1. Open that link on the TV. Tap the screen once so the sound can play, then choose **Fill the TV**.
2. Open the host page on the iPad. It connects to the one game. There is no room code.
3. On the iPad, tap **Start the show**.
4. Each round opens with a matchup screen on the TV: the two players, one from each family, against each other. Send them to the bells, then tap **Show the question**.
5. For the face-off, the two players ring real bells. On the phone, tap whoever rang first, then tap what they said. A board answer wins, and only that answer flips over. The other person answers only if the first one missed.
6. The winning family can **Play** or **Pass**. A face-off miss puts one X on the TV and does not count as one of the round's strikes. If neither answer is on the board, the phone asks you which family gets control.
7. After Play or Pass, the family answers in turn, starting with the person after their face-off player. The TV shows whose turn it is next to the team name and moves to the next person after each answer or strike. Tap answers as they name them. Tap **Strike** for a miss. Tap **Already on the board** when they repeat one, which plays the two-note sound and does not add a strike. After the last miss, the other family gets one steal. A missed steal puts one X on the TV.
8. Points sit on the board during the round. A family banks them only if they clear the board, keep them after a missed steal, or steal the round themselves. After either kind of steal, tap the remaining answers one at a time. They flip on the TV and are not added to the score.
9. **Undo** fixes a mis-tap.
10. A game is 3 rounds. When it ends, the TV shows the winner and the phone offers **Play game 2**, which uses the next 3 questions and starts both scores at zero. After the last game, the phone offers to play again from game 1.

If the phone cannot reach the TV, choose **Open the host on this computer**. That window shows the answers, so use it only when the family is not looking at that screen.

There is one game. If the board is open on a second screen, it shows the same game as the TV and follows the same taps. On the phone, tap **Festive Feud** at the top to send every screen back to the team list.

## Change the show

The [Google Sheet](https://docs.google.com/spreadsheets/d/137K_I463hQ1ViWwJuw319sAszFs0CxfLKF9N6HrzkY4/edit) is the control panel. The first tab already has the settings: team names, `answer_count` 10, `rounds_to_play` 6, and 3 strikes. Reload the TV after an edit. Rename that tab to Settings when you can. Questions and player names stay on the built-in Christmas show until the Players, Rounds, and Answers tabs exist.

| Tab | What it controls |
| --- | --- |
| Settings | Title, team names, `answer_count` (1–10), `rounds_to_play`, `rounds_per_game`, `strikes` (1–5) |
| Players | One row per person. `team` is 1 or 2. `order` is the face-off order. Add or remove rows to change the number of players. |
| Rounds | One question per row, plus a point multiplier. Leave `answer_count` blank to use the Settings value, or set it for that question only. |
| Answers | Rank 1 is the top answer. Points are the survey score. The board follows rank. `also_accept` lists other ways to say it. |

`answer_count` is how many top answers appear. The built-in questions include 10, and the board starts at the top 10. Set it to 8 or 5 for bigger plaques. `rounds_to_play` is how many questions you use in all, from the top of the Rounds tab. Blank means all of them. `rounds_per_game` splits those questions into games, and is 3 when the sheet leaves it out. With 6 questions, that is two games of 3. The built-in show uses 6 of its 10 questions.

Blank templates live in `sheet/`. In the Google Sheet: File → Import → Upload, and import each CSV as its own tab. Row 1 must stay the header row, and the tab names must stay Settings, Players, Rounds, and Answers.

The sheet is shared by link, because the public site reads it. Party questions are fine. Do not put private information in it.

Scores stay on the TV for that sitting. They are not written back to the sheet. Closing the board for more than 12 hours starts a fresh game.
