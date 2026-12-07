/**
 * How many votes of the group's usual mood every personal average starts
 * with. Three +2 votes come out near the group's mood, not at +2; a regular
 * with hundreds of votes barely moves.
 */
export const PRIOR_VOTES = 30

/** A person's average, pulled towards the group's by PRIOR_VOTES votes. */
export const shrunkAverage = (sum: number, count: number, groupMean: number) =>
	(sum + PRIOR_VOTES * groupMean) / (count + PRIOR_VOTES)
