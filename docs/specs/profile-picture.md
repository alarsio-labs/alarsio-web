# Spec: profile picture

**Status:** Proposed. Initials stay until the owner decides. No build yet. Decision record: ADR-067.
**Module:** Identity & Access (Ishant).

## What the person sees
- Profile: the big circle shows the photo if there is one, else initials (the `Avatar` kit component, which gets an optional image).
- Two buttons under the circle: **Change photo** (pick from the gallery, one image, no crop) and **Remove photo** (only when there is one).
- The header circle on the tabs shows the same picture, small.
- Offline: the last picture on the phone, or initials. Change and Remove are disabled with "Connect to the internet to change your photo."

## How it is stored
- Private bucket `avatars`: 512 KB, JPEG only. The phone compresses to a 512 px square JPEG with `expo-image-manipulator` (already in the app, ADR-037). No new library.
- One file per user at `<user_id>/avatar.jpg`. A new upload replaces it. There is no column and no table: the app asks for the path and shows initials on "not found" or any error.
- Policies on `storage.objects`, `to authenticated`: insert, update, delete and select only when the first folder of the name equals `auth.uid()`. Nobody else can read it, not even the organisation's owner.
- Not in the outbox. A picture is not a record, and it must never block capture.
- The phone keeps the file under the user's id and removes it on sign-out (shared phones, ADR-020).

## What it must not do
- No public URL. A signed URL, if used, lives for minutes and is never stored.
- No picture in the team list or on other people's screens (open question 1).
- No face detection, no filters, no upload of the original photo.

## Database (a proposal, built only after the decision)
One migration: the bucket (limits as above) and four policies (insert, update, delete, select). Nothing on `profiles`, no function. Test: another user cannot read, write or delete the file; a PNG or a file over 512 KB is refused by Storage; the owner of the organisation cannot read it.

## Tests (when built)
Phone: pick and compress, upload failure toast, offline disabled state, remove, initials fallback on error, cleared on sign-out; English and Hindi; light and dark; TalkBack reads "Change photo" and "Remove photo". Avatar stays hidden from TalkBack (it is decorative).

## Open questions for the owner
1. Should colleagues see the picture (team list, "recorded by")? Recommended no for now: a later ADR with a shared-membership policy.
2. Camera as well as gallery? Recommended gallery only, so no new permission.
3. Does deleting an account (ADR-066) remove the file from SQL, or must the phone delete it first? Needs a check on how Storage handles a SQL delete.
