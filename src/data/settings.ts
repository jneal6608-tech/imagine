import { kvGet, kvSet } from './db';
import { emitDataChange } from './events';

export async function getRoomToneOn(): Promise<boolean> {
  return (await kvGet<boolean>('roomToneOn')) ?? true;
}

export async function setRoomToneOn(on: boolean): Promise<void> {
  await kvSet('roomToneOn', on);
  emitDataChange();
}
