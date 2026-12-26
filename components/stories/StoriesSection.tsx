"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";

import { Loader2, Plus } from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAuth } from "@/context/AuthContext";

import { getUserChats } from "@/services/chats";
import { createStory, listenToStoriesForUsers } from "@/services/stories";
import { uploadImage } from "@/services/uploads";
import { getUserById } from "@/services/users";

import type { Story } from "@/types/story";
import type { UserProfile } from "@/types/userProfile";

import { toast } from "sonner";
import StoriesViewer from "./StoriesViewer";

type StoryOwner = Pick<UserProfile, "uid" | "name" | "photoURL">;

type StoryEntry = {
  story: Story;
  owner: StoryOwner;
};

type ViewerState = {
  queue: StoryEntry[];
  index: number;
};

export default function StoriesSection() {
  const { user: currentUser } = useAuth();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [myProfile, setMyProfile] = useState<StoryOwner | null>(null);
  const [contacts, setContacts] = useState<UserProfile[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [uploading, setUploading] = useState(false);
  const [viewer, setViewer] = useState<ViewerState | null>(null);

  useEffect(() => {
    if (!currentUser?.uid) {
      return;
    }

    let cancelled = false;

    async function loadContacts() {
      try {
        const [profile, chats] = await Promise.all([
          getUserById(currentUser!.uid),
          getUserChats(currentUser!.uid),
        ]);

        const contactIds = new Set(
          chats
            .flatMap((chat) => Object.keys(chat.participants ?? {}))
            .filter((uid) => uid !== currentUser!.uid),
        );

        const profiles = await Promise.all(
          [...contactIds].map(async (uid) => {
            try {
              return await getUserById(uid);
            } catch {
              return null;
            }
          }),
        );

        if (cancelled) return;

        setMyProfile(
          profile
            ? {
                uid: profile.uid,
                name: profile.name,
                photoURL: profile.photoURL,
              }
            : {
                uid: currentUser!.uid,
                name: currentUser!.displayName || "You",
                photoURL: currentUser!.photoURL || "",
              },
        );

        setContacts(
          profiles.filter((profile): profile is UserProfile =>
            Boolean(profile),
          ),
        );
      } catch (error) {
        console.error("Failed to load story contacts:", error);
        if (!cancelled) toast.error("Failed to load story contacts");
      }
    }

    void loadContacts();

    return () => {
      cancelled = true;
    };
  }, [currentUser?.uid]);

  useEffect(() => {
    if (!currentUser?.uid) {
      return;
    }

    const ownerIds = [
      currentUser.uid,
      ...contacts.map((contact) => contact.uid),
    ];

    return listenToStoriesForUsers(ownerIds, setStories);
  }, [currentUser?.uid, contacts]);

  useEffect(() => {
    const timer = setInterval(() => {
      setStories((current) =>
        current.filter((story) => story.expiresAt > Date.now()),
      );
    }, 30_000);

    return () => clearInterval(timer);
  }, []);

  const myQueue = useMemo<StoryEntry[]>(
    () =>
      myProfile
        ? stories
            .filter((story) => story.ownerId === myProfile.uid)
            .map((story) => ({ story, owner: myProfile }))
        : [],
    [stories, myProfile],
  );

  const contactsQueue = useMemo<StoryEntry[]>(
    () =>
      contacts.flatMap((contact) =>
        stories
          .filter((story) => story.ownerId === contact.uid)
          .map((story) => ({
            story,
            owner: {
              uid: contact.uid,
              name: contact.name,
              photoURL: contact.photoURL,
            },
          })),
      ),
    [contacts, stories],
  );

  const openMyStories = () => {
    if (myQueue.length > 0) {
      setViewer({ queue: myQueue, index: 0 });
    } else {
      fileInputRef.current?.click();
    }
  };

  const openContactStories = (contactId: string) => {
    const index = contactsQueue.findIndex(
      (entry) => entry.owner.uid === contactId,
    );

    if (index !== -1) {
      setViewer({ queue: contactsQueue, index });
    }
  };

  const handleImageChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (!file || !currentUser?.uid) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Choose an image file");
      event.target.value = "";
      return;
    }

    try {
      setUploading(true);

      const mediaUrl = await uploadImage(file);
      await createStory(currentUser.uid, mediaUrl);

      toast.success("Story added successfully");
    } catch (error) {
      console.error("Failed to add story:", error);
      toast.error("Failed to upload story");
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  };

  return (
    <section className="relative flex h-full w-full min-w-0 shrink-0 flex-col justify-center overflow-hidden">
      {uploading && (
        <div className="absolute right-2 top-1 z-10 flex items-center gap-1 text-[10px] font-medium text-violet-500">
          <Loader2 className="size-3 animate-spin" />
          <span>Uploading</span>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={handleImageChange}
        disabled={uploading}
      />

      {/* Stories List */}
      <div className="chat-scroll flex h-full w-full snap-x items-center gap-3 overflow-x-auto overflow-y-hidden overscroll-x-contain px-2 py-1 sm:gap-3.5 sm:px-3">

        {/* My Story */}
        <div className="flex w-13 shrink-0 snap-start flex-col items-center gap-1 sm:w-[58px]">
          <div className="group relative">
            <button
              type="button"
              onClick={openMyStories}
              disabled={uploading}
              aria-label={myQueue.length ? "View your stories" : "Add a story"}
              className={`
                flex size-12 items-center justify-center rounded-full
                p-[2.5px] transition-all duration-300
                hover:scale-105 active:scale-95
                disabled:opacity-60 sm:size-[54px]
                ${
                  myQueue.length
                    ? "bg-linear-to-tr from-violet-600 via-fuchsia-500 to-indigo-400 shadow-sm shadow-violet-500/20"
                    : "border-2 border-dashed border-zinc-300 bg-white dark:border-zinc-700 dark:bg-zinc-900"
                }
              `}
            >
              <Avatar className="size-full border-2 border-white dark:border-zinc-950">
                <AvatarImage
                  src={myProfile?.photoURL || undefined}
                  alt="Your profile"
                  className="object-cover"
                />

                <AvatarFallback className="bg-violet-500/10 text-sm font-bold text-violet-600 dark:text-violet-400">
                  {myProfile?.name?.charAt(0).toUpperCase() || "Y"}
                </AvatarFallback>
              </Avatar>
            </button>

            {/* Add Story Button */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              aria-label="Add to story"
              className="
                absolute -bottom-0.5 -right-0.5
                flex size-5 items-center justify-center
                rounded-full border-2 border-white
                bg-violet-600 text-white shadow-sm
                transition-all duration-200
                hover:scale-110 hover:bg-violet-700
                active:scale-95 disabled:opacity-60
                sm:size-6 dark:border-zinc-950
              "
            >
              <Plus className="size-3" strokeWidth={3} />
            </button>
          </div>

          <span className="w-full truncate text-center text-[10px] font-medium text-zinc-600 dark:text-zinc-400 sm:text-[11px]">
            Your story
          </span>
        </div>

        {/* Contacts Stories */}
        {contacts.map((contact) => {
          const hasStory = contactsQueue.some(
            (entry) => entry.owner.uid === contact.uid,
          );

          if (!hasStory) return null;

          return (
            <button
              key={contact.uid}
              type="button"
              onClick={() => openContactStories(contact.uid)}
              className="
                group flex w-13 shrink-0 snap-start
                flex-col items-center gap-1
                transition-transform duration-300
                hover:scale-105 active:scale-95
                sm:w-14.5
              "
            >
              <span
                className="
                  flex size-12 items-center justify-center
                  rounded-full
                  bg-linear-to-tr from-violet-600 via-fuchsia-500 to-indigo-400
                  p-[2.5px]
                  shadow-sm shadow-violet-500/15
                  transition-all duration-300
                  group-hover:shadow-md group-hover:shadow-violet-500/25
                  sm:size-13.5
                "
              >
                <Avatar className="size-full border-2 border-white dark:border-zinc-950">
                  <AvatarImage
                    src={contact.photoURL || undefined}
                    alt={contact.name}
                    className="object-cover"
                  />

                  <AvatarFallback className="bg-zinc-100 text-sm font-bold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                    {contact.name?.charAt(0).toUpperCase() || "U"}
                  </AvatarFallback>
                </Avatar>
              </span>

              <span className="w-full truncate text-center text-[10px] font-medium text-zinc-600 transition-colors group-hover:text-violet-600 dark:text-zinc-400 dark:group-hover:text-violet-400 sm:text-[11px]">
                {contact.name.split(" ")[0]}
              </span>
            </button>
          );
        })}

        {myQueue.length === 0 && contactsQueue.length === 0 && (
          <div className="flex min-h-12 shrink-0 items-center px-1">
            <p className="text-[10px] font-medium text-zinc-400 dark:text-zinc-500 sm:text-[11px]">
              No other stories yet
            </p>
          </div>
        )}
      </div>

      {viewer && (
        <StoriesViewer
          queue={viewer.queue}
          index={viewer.index}
          currentUserId={currentUser?.uid ?? ""}
          onIndexChange={(index: number) => {
            if (index < 0 || index >= viewer.queue.length) {
              setViewer(null);
              return;
            }

            setViewer((current) => (current ? { ...current, index } : null));
          }}
          onClose={() => setViewer(null)}
        />
      )}
    </section>
  );
}
