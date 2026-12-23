import { EventEmitter } from "node:events";
import type { OrderDTO } from "@twiggy/shared";

interface OrderEventPayload {
  userId: string;
  order: OrderDTO;
}

class OrderEventBus extends EventEmitter {
  emitOrderUpdated(userId: string, order: OrderDTO): void {
    this.emit("order_updated", { userId, order } satisfies OrderEventPayload);
  }

  onOrderUpdated(listener: (payload: OrderEventPayload) => void): () => void {
    this.on("order_updated", listener);
    return () => this.off("order_updated", listener);
  }
}

export const orderEvents = new OrderEventBus();
orderEvents.setMaxListeners(100);
