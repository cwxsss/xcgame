import React, { useMemo } from 'react';
import { DoudizhuBoard } from '../doudizhu/DoudizhuBoard';
import { paodekuaiTable } from './table';

export function PaodekuaiBoard(props) {
  const { G, ctx, playerID } = props;
  const rules = useMemo(
    () => paodekuaiTable(G, ctx.currentPlayer, playerID),
    [G, ctx.currentPlayer, playerID],
  );
  return (
    <DoudizhuBoard
      {...props}
      G={rules.G}
      rules={rules}
    />
  );
}
