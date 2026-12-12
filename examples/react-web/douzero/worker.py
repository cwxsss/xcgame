"""Offline, CPU-only DouZero-WP action scorer. See README.md for attribution."""

from collections import Counter
from io import BytesIO
import json
import sys

import torch
from torch import nn

from prepare import MODELS, verify


# In server turn order. The two farmers have separate checkpoints.
ROLES = ("landlord", "landlord_down", "landlord_up")
DECK = Counter({rank: 4 if rank <= 15 else 1 for rank in range(3, 18)})


def encode(cards):
    """Four unary bits per rank (3..2), then one bit for each joker."""
    counts = Counter(cards)
    if not counts <= DECK:
        raise ValueError("Invalid card ranks or counts")
    return [int(counts[rank] > i) for rank, size in DECK.items() for i in range(size)]


def one_hot(index, size):
    if not 0 <= index < size:
        raise ValueError("Invalid card or bomb count")
    result = [0] * size
    result[index] = 1
    return result


def features(role, hand, history):
    """Reconstruct DouZero's information set from the bot's own hand and public plays."""
    seat = ROLES.index(role)
    if len(history) % 3 != seat:
        raise ValueError("Turn does not match the public history")

    unseen = DECK.copy()
    unseen.subtract(hand)
    played = [[], [], []]
    last = [[], [], []]
    bombs = 0
    for turn, cards in enumerate(history):
        unseen.subtract(cards)
        played[turn % 3].extend(cards)
        last[turn % 3] = cards
        if (len(cards) == 4 and len(set(cards)) == 1) or sorted(cards) == [16, 17]:
            bombs += 1
    if any(count < 0 for count in unseen.values()):
        raise ValueError("Hand and plays exceed the deck")
    remaining = [size - len(cards) for size, cards in zip((20, 17, 17), played)]
    if not hand or remaining[seat] != len(hand):
        raise ValueError("Hand size does not match the public history")

    # A single pass leaves the previous play active. Two passes reset the trick.
    target = next((cards for cards in reversed(history[-2:]) if cards), [])
    state = encode(hand) + encode(unseen)
    if seat == 0:
        state += encode(target) + encode(played[2]) + encode(played[1])
        state += one_hot(remaining[2] - 1, 17) + one_hot(remaining[1] - 1, 17)
    else:
        teammate = 3 - seat
        state += encode(played[0]) + encode(played[teammate])
        state += encode(target) + encode(last[0]) + encode(last[teammate])
        state += one_hot(remaining[0] - 1, 20) + one_hot(remaining[teammate] - 1, 17)
    state += one_hot(bombs, 15)

    recent = history[-15:]
    padded = [[0] * 54] * (15 - len(recent)) + [encode(move) for move in recent]
    return torch.tensor(state, dtype=torch.float32), torch.tensor(
        padded, dtype=torch.float32
    ).reshape(1, 5, 162)


class DouZero(nn.Module):
    """Independent inference implementation for the Apache-2.0 kwai/DouZero format."""

    def __init__(self, role):
        super().__init__()
        self.lstm = nn.LSTM(162, 128, batch_first=True)
        widths = [501 if role == "landlord" else 612] + [512] * 5 + [1]
        for i, (a, b) in enumerate(zip(widths, widths[1:]), 1):
            self.add_module(f"dense{i}", nn.Linear(a, b))
        data = verify(role, (MODELS / f"{role}.ckpt").read_bytes())
        weights = torch.load(BytesIO(data), map_location="cpu", weights_only=True)
        self.load_state_dict(weights, strict=True)
        self.eval()

    @torch.inference_mode()
    def forward(self, state, history, actions):
        # The LSTM input is identical for every candidate. Compute it only once.
        sequence, _ = self.lstm(history)
        common = torch.cat((sequence[0, -1], state))
        x = torch.cat((common.expand(len(actions), -1), actions), dim=1)
        for i in range(1, 6):
            x = torch.relu(getattr(self, f"dense{i}")(x))
        return self.dense6(x).flatten()


def choose(models, request):
    role, hand = request["role"], request["hand"]
    state, history = features(role, hand, request["history"])
    legal = request["legalActions"]
    held = Counter(hand)
    if not legal or any(not Counter(cards) <= held for cards in legal):
        raise ValueError("Missing actions or cards not in hand")
    actions = torch.tensor([encode(cards) for cards in legal], dtype=torch.float32)
    scores = models[role](state, history, actions)
    if not torch.isfinite(scores).all():
        raise ValueError("Invalid model scores")
    return scores.argmax().item()


def serve():
    torch.set_num_threads(1)
    models = {role: DouZero(role) for role in ROLES}
    for line in sys.stdin:
        try:
            response = {"index": choose(models, json.loads(line))}
        except (ValueError, KeyError, TypeError, RuntimeError) as error:
            response = {"error": str(error)}
        print(json.dumps(response), flush=True)


if __name__ == "__main__":
    serve()
