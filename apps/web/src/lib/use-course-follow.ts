import { useState } from "react";

/** Selection and relock request a new focus even if the athlete stays the same. */
export function useCourseFollow() {
  const [following, setFollowing] = useState(true);
  const [focusRequest, setFocusRequest] = useState(0);
  const focus = () => {
    setFollowing(true);
    setFocusRequest((request) => request + 1);
  };
  const toggleFollow = (onRelock?: () => void) => {
    if (following) setFollowing(false);
    else {
      onRelock?.();
      focus();
    }
  };
  return { following, setFollowing, focusRequest, focus, toggleFollow };
}