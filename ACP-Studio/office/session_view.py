def from_session(seat, scope, thread, current, descriptions):
    """Map one authorized current-session snapshot. Do not read conversation history.

    current must be a complete observation of this seat, not a stream of past events.
    descriptions is a local lookup keyed by (scope, thread, turn, state), never by display name.
    """
    binding=(scope,thread)
    if not all(isinstance(v,str) and v for v in binding) or not isinstance(current,dict) or (
            current.get('scope'),current.get('thread'))!=binding:
        return {'id':seat,'state':'unknown','at':0}
    row={'id':seat,'at':current.get('at'),'source':current.get('source'),'state':'unknown'}
    state=current.get('state')
    turn=current.get('turn')
    if state=='idle':
        row.update(state='idle',count=0)
    elif state in ('running','waiting') and isinstance(turn,str) and turn:
        row.update(state=state,count=int(state=='running'))
        text=descriptions.get((scope,thread,turn,state))
        if text:
            row['task' if state=='running' else 'waitingFor']=text
    if row['state']!='unknown' and isinstance(current.get('model'),str):
        row['model']=current['model']
    # An ended turn, a pending checkpoint or a worktree alone says nothing about
    # which turn is active now. Leave it unknown until the next direct observation.
    return row
