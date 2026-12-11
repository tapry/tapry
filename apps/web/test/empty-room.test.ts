// A studio's session left open overnight: the next day's guests must not see yesterday's.
import { describe, expect, it } from "vitest";
import { EMPTY_ROOM_MS } from "../src/server/live";
import { expectOk, setup } from "./harness";

describe("a session nobody is in", () => {
  const scene = async () => {
    const t = await setup();
    let token: string = t.host.token; // entering again gives the host a new one
    const stop = () => expectOk(t.client({ token }).post(`/sessions/${t.sessionId}/recordings/${t.recordingId}/stop`, {}));
    const reopen = async () => {
      const host = (await expectOk(t.hostBrowser.post(`/studios/${t.studio.id}/open`))).body;
      token = host.token;
      return host;
    };
    const join = () => t.client().post("/join", { inviteCode: t.studio.inviteCode, displayName: "Jan", consent: true });
    return { t, stop, reopen, join };
  };

  it("is ended when the host comes back, and the new one has only the host", async () => {
    const { t, stop, reopen } = await scene();
    await stop();
    t.tick(EMPTY_ROOM_MS + 1);
    const host = await reopen();
    expect(host.sessionId).not.toBe(t.sessionId);
    const state = (await t.client({ token: host.token }).get(`/sessions/${host.sessionId}/state`)).body;
    expect(state.participants.map((p: { role: string }) => p.role)).toEqual(["host"]);
    const old = (await t.client({ token: t.guest.token }).get(`/sessions/${t.sessionId}/state`)).body;
    expect(old.session.status).toBe("ended");
  });

  it("is kept while someone is still in the room, or while it records", async () => {
    const { t, stop, reopen } = await scene();
    t.tick(EMPTY_ROOM_MS + 1);
    expect((await reopen()).sessionId, "recording").toBe(t.sessionId);
    await stop();
    t.tick(EMPTY_ROOM_MS - 1000);
    await expectOk(t.call(`/sessions/${t.sessionId}/telemetry`, { alerts: [], uploadBehindS: null }));
    t.tick(EMPTY_ROOM_MS - 1000);
    expect((await reopen()).sessionId, "reported").toBe(t.sessionId);
  });

  it("can't be joined by a guest before the host comes back", async () => {
    const { t, stop, join } = await scene();
    await stop();
    t.tick(EMPTY_ROOM_MS + 1);
    expect((await join()).body.error).toBe("host_not_here");
  });
});
