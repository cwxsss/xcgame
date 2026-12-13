import React, { useMemo } from 'react';
import { DoudizhuBoard } from '../doudizhu/DoudizhuBoard';
import { CardSettings } from '../../shared/CardTools';
import { paodekuaiTable } from './table';

export function PaodekuaiBoard(props) {
  const { G, ctx, moves, playerID, isConnected, onRematch } = props;
  const rules = useMemo(
    () => paodekuaiTable(G, ctx.currentPlayer, playerID),
    [G, ctx.currentPlayer, playerID],
  );
  const between = G.handResult && !G.finalResult;
  const host = playerID === '0';
  return (
    <DoudizhuBoard
      {...props}
      G={rules.G}
      rules={rules}
      lobbySettings={
        <CardSettings
          game="paodekuai"
          {...{ G, moves, playerID, isConnected }}
        />
      }
      onRematch={between ? (host ? moves.nextHand : null) : onRematch}
      onFinishSeries={
        between && host
          ? () => {
              if (window.confirm('结束本场并按累计积分排名？'))
                moves.finishSeries();
            }
          : null
      }
    />
  );
}
