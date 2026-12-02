# Feature Specification: Friend Picks

**Feature Branch**: `main` (the owner works on main; no feature branch)

**Created**: 2026-12-02

**Status**: Draft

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

### User Story 2 - The owner sees requests in the Mac app (Priority: P2)

The owner opens Settings → Requests in the Mac app. It lists every request received: friend's name,
date, note, the picked concerts (linked to their concert pages in the catalog), number of concerts and
total size. The owner can mark a request as done once they've handed over the concerts; done requests
move below open ones. Requests are fetched from the site host on demand ("Check for requests"), using
an access key the owner enters once; without a key, the owner can paste a request's text from the
notification email instead.

**Why this priority**: the email alone already delivers the list (US1); this page makes many requests
easy to work through.

**Independent Test**: with two requests sent from the published copy, the owner presses "Check for
requests" and sees both, with names, notes, concerts and sizes; marks one done and sees it move to
"Done"; reloads and it stays done.

**Acceptance Scenarios**:

1. **Given** an access key and new requests on the host, **When** the owner checks for requests,
   **Then** new requests appear and already known ones are not duplicated.
2. **Given** a request listing a concert that is in the catalog, **When** the owner views it,
   **Then** the concert links to its page; a concert no longer in the catalog is shown by its title,
   marked "not in catalog".
3. **Given** an open request, **When** the owner marks it done, **Then** it moves to Done with the
   date, and can be reopened.
4. **Given** no access key, **When** the owner pastes the text of a request email, **Then** the
   request is added as if fetched.
5. **Given** the host can't be reached or the key is wrong, **When** the owner checks, **Then** a
   clear error is shown and known requests stay.

---

### User Story 3 - "Wanted by" hints in the catalog (Priority: P3)

In the Mac app, a concert that appears in open requests shows "Wanted by Anna, Ben" (or "Wanted by 3
friends" when many) on its page, and the catalog can be filtered to "Wanted".

**Why this priority**: a nice overview once requests exist; not needed to act on them.

**Independent Test**: with two open requests that both include one concert, its page shows both
names, and the "Wanted" filter lists it.

**Acceptance Scenarios**:

1. **Given** a concert in two open requests, **When** the owner opens its page, **Then** it shows
   "Wanted by" with both names.
2. **Given** all requests including it are done, **When** the owner opens its page, **Then** no hint
   shows.

---

### Edge Cases

- The same concert is added twice: it stays picked once.
- A picked concert is no longer in a newer published copy: My picks shows it as "no longer
  available" with remove only, and it is not sent.
- A friend sends the same list twice: two requests arrive; the owner can mark either done (no
  automatic merging).
- Very long notes or names: limited (name 60 characters, note 1,000), with the limit shown.
- Spam or junk submissions: the site's password is the first gate; the form also has a hidden
  spam trap; junk can be deleted on the Requests page.
- Browser storage unavailable (private mode, blocked): picking still works for the visit, with a
  notice that picks won't be kept after closing.
- A request for a concert the owner has since removed from the catalog: shown by title, "not in
  catalog" (US2-2).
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

**Mac app (owner)**

- **FR-009**: Settings MUST have a Requests page (editing builds only, like other owner tools)
  listing requests, open first then done, each with name, received date, note, concert count, total
  size and concerts linked to the catalog.
- **FR-010**: "Check for requests" MUST fetch submissions from the host using an owner-entered
  access key, adding only new ones (by the host's submission id). The key MUST be stored like the
  other keys: never exported in backups and never published.
- **FR-011**: The owner MUST be able to add a request by pasting the notification email's text.
- **FR-012**: The owner MUST be able to mark a request done (and reopen it) and delete a request;
  these changes stay on the Mac.
- **FR-013**: Concert pages MUST show "Wanted by …" for concerts in open requests, and the catalog
  MUST offer a "Wanted" filter.
- **FR-014**: Requests MUST be included in the owner's backup export (they're owner data) and
  excluded from the published copy.

**Governance**

- **FR-015**: Before release, the constitution MUST be amended (Principle I, publishing exception):
  friends with the site password MAY send requests through the site host's form handling; a request
  holds only a name, a note and concert ids/titles/sizes; the owner reads them back into the Mac app
  explicitly; no accounts for friends.

### Key Entities

- **Pick** (friend's browser only): a concert id with the title, size and cover shown, and when it was
  added.
- **Request**: one submission: host submission id, friend's name, note, received date, the list of
  picked concerts (id, title, size), status (open/done) and done date.
- **Requested concert**: a concert id within a request, linked to the catalog concert when it still
  exists.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A friend can pick five concerts and send the list in under 2 minutes on a phone.
- **SC-002**: 100% of sent requests reach the owner (email and the Requests page), with no lost or
  mixed-up concerts.
- **SC-003**: Picks survive closing and reopening the browser on the same device every time.
- **SC-004**: A request never contains a local path, source/drive name or file name (checked by the
  publish privacy scan and on received requests).
- **SC-005**: The owner can see everything open across all friends, with totals, on one page in
  under 10 seconds from opening Settings → Requests.

## Assumptions

- The published copy stays on Netlify, password-protected for every request (spec 001 FR-060); only
  people the owner gave the password to can pick and send.
- Netlify's built-in form handling and email notifications are available on the owner's plan
  (the free tier allows 100 submissions a month, plenty for friends).
- Friends name themselves; there are no friend accounts, and names aren't verified.
- "Size" is the concert's total size on disk; the published copy currently drops sizes, so FR-008
  adds the total size back (per concert only).
- Out of scope: copying or delivering files to friends, friend accounts, payments, replying to
  friends from the app, picks on the TV app.
- The Mac web UI and the TV app keep My list for the owner; picks exist only on the published copy.
