import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FocusEvent, type KeyboardEvent } from "react";

export type TitleRenameFn = (name: string) => Promise<boolean> | void;

export interface UseTitleRenameOptions {
  title: string;
  rename?: TitleRenameFn;
  onDraftChange: (value: string) => void;
  onDraftRevert?: () => void;
}

export interface UseTitleRenameResult {
  value: string;
  onFocus: () => void;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onBlur: (e: FocusEvent<HTMLInputElement>) => void;
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
}

export function useTitleRename({
  title,
  rename,
  onDraftChange,
  onDraftRevert,
}: UseTitleRenameOptions): UseTitleRenameResult {
  const [filenameDraft, setFilenameDraft] = useState<string>();
  const cancelRenameRef = useRef(false);
  const pendingRenameRef = useRef(false);
  const draftBaseTitleRef = useRef<string | undefined>(undefined);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const commit = useCallback(
    (name: string) => {
      if (pendingRenameRef.current || !rename) return;
      if (name === title) {
        setFilenameDraft(undefined);
        return;
      }

      // Keep the edited title visible while the rename is in flight so the
      // input does not flicker back to the previous title before saving finishes.
      setFilenameDraft(name);
      pendingRenameRef.current = true;

      let result: Promise<boolean> | void;
      try {
        result = rename(name);
      } catch (error) {
        pendingRenameRef.current = false;
        setFilenameDraft(undefined);
        throw error;
      }

      const clear = () => {
        pendingRenameRef.current = false;
        if (mountedRef.current) setFilenameDraft(undefined);
      };

      if (result && typeof result.then === "function") {
        void result.then(clear, clear);
      } else {
        clear();
      }
    },
    [rename, title],
  );

  const onFocus = useCallback(() => {
    if (rename) {
      cancelRenameRef.current = false;
    } else if (draftBaseTitleRef.current === undefined) {
      draftBaseTitleRef.current = title;
    }
  }, [rename, title]);

  const onChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      if (rename) {
        if (pendingRenameRef.current) return;
        cancelRenameRef.current = false;
        setFilenameDraft(value);
      } else {
        if (draftBaseTitleRef.current === undefined) {
          draftBaseTitleRef.current = title;
        }
        onDraftChange(value);
      }
    },
    [rename, title, onDraftChange],
  );

  const onBlur = useCallback(
    (e: FocusEvent<HTMLInputElement>) => {
      if (!rename) {
        draftBaseTitleRef.current = undefined;
        return;
      }
      if (cancelRenameRef.current) {
        cancelRenameRef.current = false;
        setFilenameDraft(undefined);
        return;
      }
      if (pendingRenameRef.current) return;
      commit(e.currentTarget.value);
    },
    [rename, commit],
  );

  const onKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (pendingRenameRef.current) return;
      if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
      e.preventDefault();
      if (e.key === "Escape") {
        e.stopPropagation();
        if (rename) {
          cancelRenameRef.current = true;
          setFilenameDraft(undefined);
        } else {
          const original = draftBaseTitleRef.current;
          draftBaseTitleRef.current = undefined;
          if (original !== undefined && original !== title) {
            onDraftChange(original);
            onDraftRevert?.();
          }
        }
        e.currentTarget.blur();
        return;
      }
      if (rename) {
        cancelRenameRef.current = false;
      } else {
        draftBaseTitleRef.current = undefined;
      }
      e.currentTarget.blur();
    },
    [rename, title, onDraftChange, onDraftRevert],
  );

  return {
    value: rename ? (filenameDraft ?? title) : title,
    onFocus,
    onChange,
    onBlur,
    onKeyDown,
  };
}
