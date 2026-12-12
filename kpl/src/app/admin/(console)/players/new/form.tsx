"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PlayerForm, EMPTY_PLAYER } from "@/components/admin/player-form";
import { PhotoUploader } from "@/components/admin/photo-uploader";
import { createPlayer } from "../actions";

export function NewPlayerForm() {
  const router = useRouter();
  const [photo, setPhoto] = useState<string | null>(null);
  return (
    <PlayerForm
      initial={EMPTY_PLAYER}
      submitLabel="Create player"
      showStatus
      before={<div><p className="mb-2 text-sm font-medium text-mist">Profile photo</p><PhotoUploader onUploaded={setPhoto} /></div>}
      onSubmit={async (v) => {
        const res = await createPlayer(v, photo);
        if (res.ok && res.data) router.push(`/admin/players/${res.data.id}`);
        return res;
      }}
    />
  );
}
