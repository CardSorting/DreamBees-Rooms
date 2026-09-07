'use client';
import { StudioWorkspace } from './studio/StudioWorkspace';
export function RoomView({slug}:{slug:string}) { return <StudioWorkspace slug={slug}/>; }
