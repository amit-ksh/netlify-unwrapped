-- Verdicts cached before the number-guard fix (Dec 8) can contain broken sentences
-- ("Ursula K. 1 on average") or guessed pronouns. Clear them so they are rewritten on next view.
DELETE FROM comparisons;
