import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_PLAYLIST_TITLE_CHARS,
  isLibraryTrackPlayable,
  isValidPlaylistOrder,
  moveItem,
  normalizePlaylistTitle,
  ownsPlaylist,
} from "./library";

describe("library (찜·플레이리스트)", () => {
  it("only the owner can modify a playlist", () => {
    assert.equal(ownsPlaylist({ userId: "u1" }, "u1"), true);
    assert.equal(ownsPlaylist({ userId: "u1" }, "u2"), false);
    assert.equal(ownsPlaylist({ userId: "" }, ""), false);
  });

  it("normalizes titles", () => {
    assert.equal(normalizePlaylistTitle("  밤  드라이브 "), "밤 드라이브");
    assert.equal(normalizePlaylistTitle("   "), null);
    assert.equal(normalizePlaylistTitle(42), null);
    assert.equal(normalizePlaylistTitle("x".repeat(200))!.length, MAX_PLAYLIST_TITLE_CHARS);
  });

  it("accepts only exact permutations as a new order", () => {
    assert.equal(isValidPlaylistOrder([1, 2, 3], [3, 1, 2]), true);
    assert.equal(isValidPlaylistOrder([1, 2, 3], [1, 2]), false);
    assert.equal(isValidPlaylistOrder([1, 2, 3], [1, 1, 2]), false);
    assert.equal(isValidPlaylistOrder([1, 2, 3], [1, 2, 4]), false);
    assert.equal(isValidPlaylistOrder([1, 2, 3], ["1", 2, 3]), false);
    assert.equal(isValidPlaylistOrder([], []), true);
  });

  it("moves items up/down with clamping", () => {
    assert.deepEqual(moveItem([1, 2, 3], 2, 1), [1, 3, 2]);
    assert.deepEqual(moveItem([1, 2, 3], 0, -1), [1, 2, 3]);
    assert.deepEqual(moveItem([1, 2, 3], 2, 5), [1, 2, 3]);
    assert.deepEqual(moveItem([1, 2, 3], 0, 1), [2, 1, 3]);
  });

  it("flags archived / deleted / unpublished tracks as not playable", () => {
    assert.equal(isLibraryTrackPlayable({ status: "PUBLISHED" }), true);
    assert.equal(isLibraryTrackPlayable({ status: "ARCHIVED", archivedAt: new Date() }), false);
    assert.equal(isLibraryTrackPlayable({ status: "PUBLISHED", isDeleted: true }), false);
    assert.equal(isLibraryTrackPlayable({ status: "PENDING" }), false);
  });
});
