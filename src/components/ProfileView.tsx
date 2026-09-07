'use client';
import { StudioWorkspace } from './studio/StudioWorkspace';
export function ProfileView({handle='me'}:{handle?:string}) { return <StudioWorkspace handle={handle}/>; }
