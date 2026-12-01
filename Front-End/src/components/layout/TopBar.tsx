
"use client";

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useAppContext } from '@/context/AppContext';
import { Search, UserPlus, X } from 'lucide-react';
import { Avatar } from '../ui/avatar';
import { cn } from '@/lib/utils';
import NotificationBell from './NotificationBell';

function getDmConvId(id1: string | undefined, id2: string | undefined): string {
  const a = Number(id1);
  const b = Number(id2);
  return `dm_${Math.min(a, b)}_${Math.max(a, b)}`;
}

const TopBar: React.FC<{ onCreateUser: () => void }> = ({ onCreateUser }) => {
  const { state, dispatch } = useAppContext();
  const [globalSearch, setGlobalSearch] = useState('');
  const [showSearchResults, setShowSearchResults] = useState(false);
  const [searchTab, setSearchTab] = useState<'chats' | 'usersGroups'>('chats');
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

  // "Chats" tab — only conversations the user actually has history with (DMs they've
  // interacted with, or are a/were a member of a group), unlike the "Users & Groups" tab
  // above which searches everyone regardless of whether a chat already exists.
  const chatSearchResults = useMemo(() => {
    if (globalSearch.length < 2) return null;
    const query = globalSearch.toLowerCase();
    const dms = state.users.filter(u => {
      if (u.id === currentUserId || !u.name.toLowerCase().includes(query)) return false;
      const meta = state.conversationMeta[getDmConvId(currentUserId, u.id)];
      return !!(meta?.chatTracked || meta?.lastMessage);
    });
    const groups = state.groups.filter(g => {
      if (!g.name.toLowerCase().includes(query)) return false;
      return g.members.includes(currentUserId) || !!state.conversationMeta[g.id]?.leftAt;
    });
    return { dms, groups };
  }, [globalSearch, state.users, state.groups, state.conversationMeta, currentUserId]);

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
          />
          {globalSearch && <button className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-muted rounded-full" onClick={() => { setGlobalSearch(''); setShowSearchResults(false); }}><X className="h-4 w-4 text-muted-foreground" /></button>}
        </div>

        {showSearchResults && searchResults && (
          <div className="absolute top-full left-0 w-full mt-2 bg-card rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.15)] border border-border p-4 max-h-[460px] overflow-y-auto animate-in fade-in slide-in-from-top-2">
            <div className="flex items-center gap-1 mb-4 p-1 bg-muted/50 rounded-xl">
              <button
                className={cn(
                  "flex-1 text-xs font-bold uppercase tracking-widest py-2 rounded-lg transition-all",
                  searchTab === 'chats' ? "bg-card shadow-sm text-primary" : "text-muted-foreground hover:text-foreground"
                )}
                onClick={() => setSearchTab('chats')}
              >
                Chats
              </button>
              <button
                className={cn(
                  "flex-1 text-xs font-bold uppercase tracking-widest py-2 rounded-lg transition-all",
                  searchTab === 'usersGroups' ? "bg-card shadow-sm text-primary" : "text-muted-foreground hover:text-foreground"
                )}
                onClick={() => setSearchTab('usersGroups')}
              >
                Users &amp; Groups
              </button>
            </div>

            {searchTab === 'chats' ? (
              !chatSearchResults || (chatSearchResults.dms.length === 0 && chatSearchResults.groups.length === 0) ? (
                <div className="text-center py-10 opacity-50">
                  <Search className="h-10 w-10 mx-auto mb-2 text-muted-foreground" />
                  <p className="text-sm font-bold uppercase tracking-widest">No matching chats</p>
                </div>
              ) : (
                <div className="space-y-6">
                  {chatSearchResults.dms.length > 0 && (
                    <div>
                      <h4 className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest mb-3 px-2">Direct Messages</h4>
                      <div className="space-y-1">
                        {chatSearchResults.dms.map(u => (
                          <div
                            key={u.id}
                            className="flex items-center gap-3 p-2.5 rounded-xl transition-all hover:bg-muted cursor-pointer"
                            onClick={() => handleSelectResult('dm', u)}
                          >
                            <Avatar name={u.name} src={u.avatar} size="sm" status={u.status} showStatus />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-bold text-foreground truncate">{u.name}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {chatSearchResults.groups.length > 0 && (
                    <div>
                      <h4 className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest mb-3 px-2">Group Chats</h4>
                      <div className="space-y-1">
                        {chatSearchResults.groups.map(g => (
                          <div key={g.id} className="flex items-center gap-3 p-2.5 hover:bg-muted rounded-xl cursor-pointer transition-all" onClick={() => handleSelectResult('group', g)}>
                            <div className="h-9 w-9 rounded-xl bg-secondary flex items-center justify-center text-white font-bold text-xs shrink-0 shadow-sm">{g.name[0]}</div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-bold text-foreground truncate">{g.name}</p>
                              <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-tighter">{g.members.length} Members</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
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
                      {searchResults.people.map(u => (
                        <div
                          key={u.id}
                          className={cn(
                            "flex items-center gap-3 p-2.5 rounded-xl transition-all",
                            u.isActive === false
                              ? "opacity-60 cursor-default"
                              : "hover:bg-muted cursor-pointer"
                          )}
                          onClick={() => u.isActive !== false && handleSelectResult('dm', u)}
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
                      ))}
                    </div>
                  </div>
                )}
                {searchResults.groups.length > 0 && (
                  <div>
                    <h4 className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest mb-3 px-2">Work Groups</h4>
                    <div className="space-y-1">
                      {searchResults.groups.map(g => (
                        <div key={g.id} className="flex items-center gap-3 p-2.5 hover:bg-muted rounded-xl cursor-pointer transition-all" onClick={() => handleSelectResult('group', g)}>
                          <div className="h-9 w-9 rounded-xl bg-secondary flex items-center justify-center text-white font-bold text-xs shrink-0 shadow-sm">{g.name[0]}</div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-bold text-foreground truncate">{g.name}</p>
                            <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-tighter">{g.members.length} Members</p>
                          </div>
                        </div>
                      ))}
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
