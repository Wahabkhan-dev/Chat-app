
"use client";

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAppContext } from '@/context/AppContext';
import { Search, UserPlus, X, Loader2 } from 'lucide-react';
import { Avatar } from '../ui/avatar';
import { cn } from '@/lib/utils';
import NotificationBell from './NotificationBell';
import { searchMessages, toPlainText, MIN_SEARCH_LENGTH, type MessageSearchResult } from '@/services/search';

const TopBar: React.FC<{ onCreateUser: () => void }> = ({ onCreateUser }) => {
  const { state, dispatch } = useAppContext();
  const router = useRouter();
  const [globalSearch, setGlobalSearch] = useState('');
  const [showSearchResults, setShowSearchResults] = useState(false);
  const [searchTab, setSearchTab] = useState<'chats' | 'usersGroups'>('usersGroups');
  const [messageResults, setMessageResults] = useState<MessageSearchResult[]>([]);
  const [messageSearchLoading, setMessageSearchLoading] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const currentUserId = String(state.currentUser?.id || '');

  // Close the results dropdown on a click anywhere outside the search box/results.
  useEffect(() => {
    if (!showSearchResults) return;
    const handleOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setShowSearchResults(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showSearchResults]);

  const searchResults = useMemo(() => {
    if (globalSearch.length < 2) return null;
    return {
      people: state.users.filter(u => u.name.toLowerCase().includes(globalSearch.toLowerCase())),
      groups: state.groups.filter(g => g.name.toLowerCase().includes(globalSearch.toLowerCase())),
    };
  }, [globalSearch, state.users, state.groups]);

  // "Chats" tab — searches actual message CONTENT on the server (not just conversation
  // names), same endpoint the in-conversation search panel uses. Debounced so every
  // keystroke doesn't fire a request; a generation counter discards stale responses
  // that resolve out of order (fast typing + network jitter).
  const messageSearchGeneration = useRef(0);
  useEffect(() => {
    if (searchTab !== 'chats' || globalSearch.trim().length < MIN_SEARCH_LENGTH) {
      setMessageResults([]);
      setMessageSearchLoading(false);
      return;
    }
    const generation = ++messageSearchGeneration.current;
    setMessageSearchLoading(true);
    const timer = setTimeout(async () => {
      const results = await searchMessages(globalSearch.trim(), undefined, 30);
      if (generation === messageSearchGeneration.current) {
        setMessageResults(results);
        setMessageSearchLoading(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [globalSearch, searchTab]);

  // Resolve a message-search hit's conversation into a displayable {type, id, name, avatar}
  // the same shape SET_ACTIVE_CONVERSATION expects — a DM's conversationId doesn't carry a
  // name, so the other participant has to be looked up from the "dm_<a>_<b>" id itself.
  const resolveConversation = (conversationId: string) => {
    if (conversationId.startsWith('dm_')) {
      const [, a, b] = conversationId.split('_');
      const otherId = String(a) === currentUserId ? String(b) : String(a);
      const other = state.users.find(u => String(u.id) === otherId);
      return { type: 'dm' as const, id: conversationId, name: other?.name || 'User', avatar: other?.avatar || null };
    }
    const group = state.groups.find(g => g.id === conversationId);
    return { type: 'group' as const, id: conversationId, name: group?.name || 'Group', avatar: null };
  };

  const handleSelectMessageResult = (result: MessageSearchResult) => {
    dispatch({ type: 'SET_ACTIVE_CONVERSATION', payload: resolveConversation(result.conversationId) });
    dispatch({ type: 'SET_ACTIVE_VIEW', payload: 'chat' });
    try { router.replace(`${window.location.pathname}?focusMessageId=${result.id}`); } catch {}
    setGlobalSearch('');
    setShowSearchResults(false);
  };

  const handleSelectResult = (type: 'dm' | 'group', item: any) => {
    let id: string;
    if (type === 'dm') {
      const a = Number(state.currentUser?.id);
      const b = Number(item.id);
      id = `dm_${Math.min(a, b)}_${Math.max(a, b)}`;
    } else {
      id = item.id;
    }
    dispatch({ type: 'SET_ACTIVE_CONVERSATION', payload: { type, id, name: item.name, avatar: item.avatar || null } });
    dispatch({ type: 'SET_ACTIVE_VIEW', payload: 'chat' });
    setGlobalSearch('');
    setShowSearchResults(false);
  };

  // Flat, keyboard-navigable view of whichever tab is currently showing — lets arrow
  // keys/Enter work the same way regardless of whether the list is message hits or
  // people/groups. Inactive users are skipped since clicking them is a no-op anyway.
  type FlatItem =
    | { kind: 'message'; result: MessageSearchResult }
    | { kind: 'dm'; user: any }
    | { kind: 'group'; group: any };

  const flatItems: FlatItem[] = useMemo(() => {
    if (searchTab === 'chats') {
      return messageResults.map(result => ({ kind: 'message' as const, result }));
    }
    if (!searchResults) return [];
    return [
      ...searchResults.people.filter(u => u.isActive !== false).map(user => ({ kind: 'dm' as const, user })),
      ...searchResults.groups.map(group => ({ kind: 'group' as const, group })),
    ];
  }, [searchTab, messageResults, searchResults]);

  useEffect(() => { setHighlightedIndex(0); }, [searchTab, globalSearch]);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showSearchResults || flatItems.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex(i => Math.min(i + 1, flatItems.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex(i => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = flatItems[highlightedIndex];
      if (!item) return;
      if (item.kind === 'message') handleSelectMessageResult(item.result);
      else if (item.kind === 'dm') handleSelectResult('dm', item.user);
      else handleSelectResult('group', item.group);
    }
  };

  return (
    <div className="h-14 border-b bg-card text-card-foreground hidden md:flex items-center justify-between px-3 md:px-6 shrink-0 relative z-50 shadow-sm gap-2">
      <div className="flex-1 max-w-2xl relative mx-auto group" ref={searchContainerRef}>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
          <input
            type="text"
            placeholder="Search team members or group spaces..."
            className="w-full pl-10 pr-10 py-2 bg-muted/40 border-none rounded-xl text-sm focus:ring-2 focus:ring-primary/20 outline-none transition-all font-medium"
            value={globalSearch}
            onChange={(e) => { setGlobalSearch(e.target.value); setShowSearchResults(true); }}
            onFocus={() => setShowSearchResults(true)}
            onKeyDown={handleSearchKeyDown}
          />
          {globalSearch && <button className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-muted rounded-full" onClick={() => { setGlobalSearch(''); setShowSearchResults(false); }}><X className="h-4 w-4 text-muted-foreground" /></button>}
        </div>

        {showSearchResults && searchResults && (
          <div className="absolute top-full left-0 w-full mt-2 bg-card rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.15)] border border-border p-4 max-h-[460px] overflow-y-auto animate-in fade-in slide-in-from-top-2">
            <div className="flex items-center gap-1 mb-4 p-1 bg-muted/50 rounded-xl">
              <button
                className={cn(
                  "flex-1 text-xs font-bold uppercase tracking-widest py-2 rounded-lg transition-all",
                  searchTab === 'usersGroups' ? "bg-card shadow-sm text-primary" : "text-muted-foreground hover:text-foreground"
                )}
                onClick={() => setSearchTab('usersGroups')}
              >
                Users &amp; Groups
              </button>
              <button
                className={cn(
                  "flex-1 text-xs font-bold uppercase tracking-widest py-2 rounded-lg transition-all",
                  searchTab === 'chats' ? "bg-card shadow-sm text-primary" : "text-muted-foreground hover:text-foreground"
                )}
                onClick={() => setSearchTab('chats')}
              >
                Chats
              </button>
            </div>

            {searchTab === 'chats' ? (
              messageSearchLoading ? (
                <div className="text-center py-10 opacity-60">
                  <Loader2 className="h-6 w-6 mx-auto mb-2 animate-spin text-primary" />
                  <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Searching messages…</p>
                </div>
              ) : messageResults.length === 0 ? (
                <div className="text-center py-10 opacity-50">
                  <Search className="h-10 w-10 mx-auto mb-2 text-muted-foreground" />
                  <p className="text-sm font-bold uppercase tracking-widest">No matching messages</p>
                </div>
              ) : (
                <div>
                  <h4 className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest mb-3 px-2">Messages</h4>
                  <div className="space-y-1">
                    {messageResults.map((result, idx) => {
                      const conv = resolveConversation(result.conversationId);
                      return (
                        <div
                          key={result.id}
                          className={cn(
                            "flex items-center gap-3 p-2.5 rounded-xl transition-all cursor-pointer",
                            idx === highlightedIndex ? "bg-primary/10 ring-1 ring-primary/30" : "hover:bg-muted"
                          )}
                          onClick={() => handleSelectMessageResult(result)}
                          onMouseEnter={() => setHighlightedIndex(idx)}
                        >
                          {conv.type === 'dm' ? (
                            <Avatar name={conv.name} src={conv.avatar} size="sm" />
                          ) : (
                            <div className="h-9 w-9 rounded-xl bg-secondary flex items-center justify-center text-white font-bold text-xs shrink-0 shadow-sm">{conv.name[0]}</div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-bold text-foreground truncate">{conv.name}</p>
                              {result.sender && <span className="text-[10px] text-muted-foreground font-medium shrink-0">· {result.sender.name}</span>}
                            </div>
                            <p className="text-xs text-muted-foreground truncate">{toPlainText(result.content)}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )
            ) : searchResults.people.length === 0 && searchResults.groups.length === 0 ? (
              <div className="text-center py-10 opacity-50">
                <Search className="h-10 w-10 mx-auto mb-2 text-muted-foreground" />
                <p className="text-sm font-bold uppercase tracking-widest">No matching results</p>
              </div>
            ) : (
              <div className="space-y-6">
                {searchResults.people.length > 0 && (
                  <div>
                    <h4 className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest mb-3 px-2">People</h4>
                    <div className="space-y-1">
                      {searchResults.people.map(u => {
                        const flatIdx = flatItems.findIndex(fi => fi.kind === 'dm' && fi.user.id === u.id);
                        return (
                        <div
                          key={u.id}
                          className={cn(
                            "flex items-center gap-3 p-2.5 rounded-xl transition-all",
                            u.isActive === false
                              ? "opacity-60 cursor-default"
                              : flatIdx === highlightedIndex
                                ? "bg-primary/10 ring-1 ring-primary/30 cursor-pointer"
                                : "hover:bg-muted cursor-pointer"
                          )}
                          onClick={() => u.isActive !== false && handleSelectResult('dm', u)}
                          onMouseEnter={() => flatIdx !== -1 && setHighlightedIndex(flatIdx)}
                        >
                          <Avatar
                            name={u.name}
                            src={u.avatar}
                            size="sm"
                            status={u.isActive === false ? undefined : u.status}
                            showStatus={u.isActive !== false}
                            className={u.isActive === false ? 'grayscale' : ''}
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-bold text-foreground truncate">{u.name}</p>
                              {u.isActive === false && (
                                <span className="shrink-0 text-[9px] font-bold text-muted-foreground uppercase bg-muted px-1.5 py-0.5 rounded">Inactive</span>
                              )}
                            </div>
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                {searchResults.groups.length > 0 && (
                  <div>
                    <h4 className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest mb-3 px-2">Work Groups</h4>
                    <div className="space-y-1">
                      {searchResults.groups.map(g => {
                        const flatIdx = flatItems.findIndex(fi => fi.kind === 'group' && fi.group.id === g.id);
                        return (
                        <div
                          key={g.id}
                          className={cn(
                            "flex items-center gap-3 p-2.5 rounded-xl cursor-pointer transition-all",
                            flatIdx === highlightedIndex ? "bg-primary/10 ring-1 ring-primary/30" : "hover:bg-muted"
                          )}
                          onClick={() => handleSelectResult('group', g)}
                          onMouseEnter={() => flatIdx !== -1 && setHighlightedIndex(flatIdx)}
                        >
                          <div className="h-9 w-9 rounded-xl bg-secondary flex items-center justify-center text-white font-bold text-xs shrink-0 shadow-sm">{g.name[0]}</div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-bold text-foreground truncate">{g.name}</p>
                            <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-tighter">{g.members.length} Members</p>
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-1 md:gap-3 ml-1 md:ml-4 shrink-0">
        {state.currentUser?.role === 'admin' && (
          <button onClick={onCreateUser} className="p-2 hover:bg-muted rounded-full transition-all text-muted-foreground hover:text-primary flex items-center gap-2 md:px-3 border border-transparent hover:border-primary/20">
            <UserPlus className="h-4 w-4" />
            <span className="text-[11px] font-bold uppercase tracking-widest hidden md:inline">Add Member</span>
          </button>
        )}

        <NotificationBell />
      </div>
    </div>
  );
};

export default TopBar;
