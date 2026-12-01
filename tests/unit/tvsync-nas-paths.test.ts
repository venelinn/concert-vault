import assert from "node:assert/strict"
import { test } from "node:test"
import { nasLocation, parseLocalVolumes, parseMounts, parseSharePoints } from "../../src/lib/tvsync/nas-paths.ts"

const OUTPUT = `/dev/disk3s1s1 on / (apfs, sealed, local, read-only, journaled)
//venelinn@nas._smb._tcp.local/disk on /Volumes/disk (smbfs, nodev, nosuid, mounted by venelin)
//venelinn@nas.local/ConcertVaultTV on /Volumes/ConcertVaultTV (smbfs, nodev, nosuid, mounted by venelin)
//me@nas.local/Music%20Video on /Volumes/Music Video (smbfs, nodev, nosuid, mounted by me)
//me@nas.local/disk/sub on /Volumes/disk-1 (smbfs, nodev, nosuid, mounted by me)
/dev/disk6s1 on /Volumes/8TB (hfs, local, nodev, nosuid, journaled, noowners)`

test("parses only SMB mounts, decoding share names with spaces", () => {
  assert.deepEqual(parseMounts(OUTPUT), [
    { share: "disk", mountPoint: "/Volumes/disk" },
    { share: "ConcertVaultTV", mountPoint: "/Volumes/ConcertVaultTV" },
    { share: "Music Video", mountPoint: "/Volumes/Music Video" },
    { share: "disk/sub", mountPoint: "/Volumes/disk-1" },
  ])
})

test("maps files on SMB mounts to share paths, others to null", () => {
  const mounts = parseMounts(OUTPUT)
  assert.equal(nasLocation("/Volumes/disk/Music Video/HD/x.mkv", mounts), "disk/Music Video/HD/x.mkv")
  assert.equal(nasLocation("/Volumes/Music Video/a b/c.mkv", mounts), "Music Video/a b/c.mkv")
  assert.equal(nasLocation("/Volumes/disk-1/y.mkv", mounts), "disk/sub/y.mkv")
  assert.equal(nasLocation("/Volumes/8TB/HD Videos/z.mkv", mounts), null)
  // A sibling whose name starts like a mount point is not inside it.
  assert.equal(nasLocation("/Volumes/diskette/w.mkv", mounts), null)
  assert.equal(nasLocation("/Volumes/disk", mounts), "disk")
})

test("the deepest mount point wins", () => {
  const mounts = [
    { share: "outer", mountPoint: "/Volumes/a" },
    { share: "inner", mountPoint: "/Volumes/a/b" },
  ]
  assert.equal(nasLocation("/Volumes/a/b/c.mkv", mounts), "inner/c.mkv")
  assert.equal(nasLocation("/Volumes/a/c.mkv", mounts), "outer/c.mkv")
})

const SHARING = `			List of Share Points
name:		8TB
path:		/Volumes/8TB
	smb:	{
    		name:	8TB
    		shared:	1
    		guest access:	0
    		read-only:	1
	}

name:		Old
path:		/Users/me/Old
	smb:	{
    		name:	Old
    		shared:	0
	}

name:		Venelin's Public Folder
path:		/Users/venelin/Public
	smb:	{
    		name:	Venelin's Public Folder
    		shared:	1
	}`

test("the Mac's own shared folders count as shares; unshared ones don't", () => {
  const shares = parseSharePoints(SHARING)
  assert.deepEqual(shares, [
    { share: "8TB", mountPoint: "/Volumes/8TB" },
    { share: "Venelin's Public Folder", mountPoint: "/Users/venelin/Public" },
  ])
  assert.equal(nasLocation("/Volumes/8TB/HD Videos/HD Ext/x.mkv", shares), "8TB/HD Videos/HD Ext/x.mkv")
})

test("the Mac's own disks under /Volumes are shares named after the volume; network mounts are not", () => {
  const volumes = parseLocalVolumes(OUTPUT)
  assert.deepEqual(volumes, [{ share: "8TB", mountPoint: "/Volumes/8TB" }])
  assert.equal(nasLocation("/Volumes/8TB/HD Videos/HD Ext/x.mkv", volumes), "8TB/HD Videos/HD Ext/x.mkv")
})
