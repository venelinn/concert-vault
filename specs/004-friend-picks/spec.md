# Feature Specification: Friend Picks

**Feature Branch**: `main` (the owner works on main; no feature branch)

**Created**: 2026-12-02

**Status**: Draft

**Scope note (owner, 2026-12-02)**: this is for occasional, special cases: friends browse the
library visually and point at what they'd like. The owner reads requests in the email; there is no
request management in the Mac app.

**Input**: User description: "Friend picks (keep it simple). On the read-only published web copy (Netlify,
password-protected, spec 001 FR-058–FR-062), friends can pick concerts they'd like a copy of, like a
shopping cart … Sending uses Netlify Forms on the same site … In the Mac app, a Requests page under
Settings … Needs a constitution amendment."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A friend picks concerts and sends the list (Priority: P1)

A friend opens the owner's published catalog (with the password the owner gave them), browses, and
adds concerts to "My picks" from posters and concert pages, like adding to a cart. A counter in the
top bar shows how many are picked. On the My picks page they see each pick (cover, band, show, year,
quality, size) and the total size, remove any they changed their mind about, enter their name and an
optional note, and press Send. They see a thank-you, and their list is emptied.

**Why this priority**: this is the whole point: the owner learns who wants what without collecting
lists over chats.

**Independent Test**: on a published copy, pick three concerts, close the tab, reopen the site, see
the three picks still there, remove one, send with a name; the owner receives the request (email
from the site host) listing the friend's name, note and the two concerts.

**Acceptance Scenarios**:

1. **Given** a concert not picked, **When** the friend chooses "Add to my picks" on its poster or
   page, **Then** it shows as picked there and the top-bar counter goes up by one.
2. **Given** picked concerts, **When** the friend closes the browser and comes back later on the same
   device, **Then** the picks are still there.
3. **Given** the My picks page with picks, **When** the friend removes one, **Then** it disappears,
   and the count and total size update.
4. **Given** picks and no name entered, **When** the friend presses Send, **Then** sending is refused
   with a message asking for their name, and the picks are kept.
5. **Given** picks and a name, **When** the friend presses Send and it succeeds, **Then** a thank-you
   is shown, the picks are cleared and the counter returns to zero.
6. **Given** picks and a name, **When** sending fails (offline, host error), **Then** an error is
   shown and the picks, name and note are kept so they can try again.
7. **Given** no picks, **When** the friend opens My picks, **Then** an empty state invites them to
   browse, and Send is not offered.

---

### Edge Cases

- The same concert is added twice: it stays picked once.
- A picked concert is no longer in a newer published copy: My picks shows it as "no longer
  available" with remove only, and it is not sent.
- A friend sends the same list twice: two emails arrive; nothing is merged.
- Very long notes or names: limited (name 60 characters, note 1,000), with the limit shown.
- Spam or junk submissions: the site's password is the first gate; the form also has a hidden
  spam trap.
- Browser storage unavailable (private mode, blocked): picking still works for the visit, with a
  notice that picks won't be kept after closing.
- The owner republishes while a friend has picks: picks stay (they're kept by concert id).

## Requirements *(mandatory)*

### Functional Requirements

**Published site (friends)**

- **FR-001**: The published copy MUST offer "Add to my picks" / "Picked" on posters and concert
  pages, and a My picks entry with a count in the top bar.
- **FR-002**: Picks MUST be kept only in the friend's browser on that device, surviving closing the
  tab and browser, until sent or removed. Nothing about picks is sent anywhere before Send.
- **FR-003**: The My picks page MUST list each pick with cover, band, show, year, quality and size,
  the total size, and a remove action; plus a required name (max 60 characters), an optional note
  (max 1,000) and Send.
- **FR-004**: Send MUST submit the request to the same site's host only (no other service, no
  third-party script): friend's name, note, and for each pick the concert's id, title (band, show,
  year) and size. It MUST NOT contain anything the published copy excludes (paths, source/drive
  names, file names).
- **FR-005**: After a successful send, the page MUST show a thank-you and clear the picks; on
  failure it MUST keep picks, name and note and show an error.
- **FR-006**: The owner MUST receive a notification (email from the host) for each request.
- **FR-007**: Picks MUST NOT appear in the Mac app's own web UI or the TV app (published copy only).
- **FR-008**: The published copy MUST include each concert's total size and quality so friends can
  see what they're asking for (per-file details stay excluded, spec 001 FR-059).

**Governance**

- **FR-009**: Each request email MUST be readable on its own: friend's name, note, number of
  concerts, total size, and one line per concert (band — show, year, size) with a link to that
  concert's page on the published site.
- **FR-010**: The constitution is amended (v3.5.0, 2026-12-02) (Principle I, publishing exception):
  visitors with the site password MAY send a pick list through the site host's own form handling,
  which the host keeps and emails to the owner; it holds only a name, a note and concert
  titles/ids/sizes; nothing is read back into the Mac app; no accounts for friends.

### Key Entities

- **Pick** (friend's browser only): a concert id with the title, size and cover shown, and when it was
  added.
- **Request**: one submission, kept by the site host and emailed to the owner: friend's name, note,
  date, and the picked concerts (id, title, size).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A friend can pick five concerts and send the list in under 2 minutes on a phone.
- **SC-002**: 100% of sent requests reach the owner by email, with no lost or mixed-up concerts.
- **SC-003**: Picks survive closing and reopening the browser on the same device every time.
- **SC-004**: A request never contains a local path, source/drive name or file name (checked by the
  publish privacy scan and on received requests).
- **SC-005**: From the email alone, the owner can tell who wants which concerts and how much space
  that takes, without opening the Mac app.

## Assumptions

- The published copy stays on Netlify, password-protected for every request (spec 001 FR-060); only
  people the owner gave the password to can pick and send.
- Netlify's built-in form handling and email notifications are available on the owner's plan
  (the free tier allows 100 submissions a month, plenty for friends).
- Friends name themselves; there are no friend accounts, and names aren't verified.
- "Size" is the concert's total size on disk; the published copy currently drops sizes, so FR-008
  adds the total size back (per concert only).
- Out of scope: a Requests page or any import into the Mac app, "wanted by" hints, copying or
  delivering files to friends, friend accounts, payments, picks on the TV app. (Possible later, if
  it's ever used a lot.)
- The Mac web UI and the TV app keep My list for the owner; picks exist only on the published copy.
