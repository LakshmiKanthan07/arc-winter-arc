// Key builders for the single ARC table (docs/data-model.md §2). Pure.
/** Sparse GSI on GroupMember items ("my groups"). */
export const ARC_GSI_BY_USER = 'byUser'
export const userPk = (userId: string) => `USER#${userId}`
export const groupPk = (groupId: string) => `GROUP#${groupId}`

export const keys = {
  profile: (userId: string) => ({ pk: userPk(userId), sk: 'PROFILE' }),
  goal: (userId: string, effectiveFrom: string) => ({
    pk: userPk(userId),
    sk: `GOAL#${effectiveFrom}`,
  }),
  session: (userId: string, date: string) => ({ pk: userPk(userId), sk: `SESSION#${date}` }),
  /** checkInId starts with the local date (newDatedId), so the sk sorts by day. */
  checkIn: (userId: string, checkInId: string) => ({
    pk: userPk(userId),
    sk: `CHECKIN#${checkInId}`,
  }),
  checkInDay: (userId: string, localDate: string) => ({
    pk: userPk(userId),
    sk: `CHECKIN_DAY#${localDate}`,
  }),
  suggestion: (userId: string, suggestionId: string) => ({
    pk: userPk(userId),
    sk: `SUGGESTION#${suggestionId}`,
  }),
  faceCheck: (userId: string, checkId: string) => ({
    pk: userPk(userId),
    sk: `FACECHECK#${checkId}`,
  }),
  weight: (userId: string, localDate: string) => ({
    pk: userPk(userId),
    sk: `WEIGHT#${localDate}`,
  }),
  group: (groupId: string) => ({ pk: groupPk(groupId), sk: 'META' }),
  member: (groupId: string, userId: string) => ({
    pk: groupPk(groupId),
    sk: `MEMBER#${userId}`,
    gsi1pk: userPk(userId),
    gsi1sk: `GROUP#${groupId}`,
  }),
  invite: (code: string) => ({ pk: `INVITE#${code}`, sk: 'INVITE' }),
}

/** `<YYYY-MM-DD>_<uuid>`: date-prefixed ids sort by day and are directly addressable (check-ins, suggestions). */
export const newDatedId = (localDate: string) => `${localDate}_${crypto.randomUUID()}`
