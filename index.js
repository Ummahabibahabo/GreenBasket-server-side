
import express from 'express';
import cors from "cors";
import "dotenv/config";
import { MongoClient, ObjectId } from 'mongodb';
import SSLCommerzPayment from "sslcommerz-lts";
import { GoogleGenAI } from "@google/genai";
const app = express();
const port = process.env.PORT || 5000;

// middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cors());

console.log("Mongo URL exists:", !!process.env.MONGO_DB_URL);

const mongoUrl = process.env.MONGO_DB_URL;

if (!mongoUrl) {
  throw new Error("MONGO_DB_URL is missing!");
}

const client = new MongoClient(mongoUrl);

export async function connectToMongoDB() {
  await client.connect();
  console.log("You successfully connected to MongoDB!");
  return client;
}

const connectedClient = await connectToMongoDB();

const database = connectedClient.db("greenBasketDb");
const usersCollection = database.collection("user");
const sessionCollection = database.collection("session");
const productCollection = database.collection("products");
const cartCollection = database.collection("carts")
const orderCollection = database.collection("orders")
// Gemini API Key Validation
if (!process.env.GEMINI_API_KEY) {
  throw new Error("GEMINI_API_KEY is missing!");
}

// Gemini AI Configuration
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});
// home route
app.get('/', (req, res) => {
  res.send('Hello World!');
});
// verifyToken
const verifyToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).send({
        message: "Authorization token missing",
      });
    }

    const token = authHeader.split(" ")[1];

    if (!token) {
      return res.status(401).send({
        message: "Token missing",
      });
    }

    const session = await sessionCollection.findOne({ token });

    if (!session) {
      console.log("Session not found in database");

      return res.status(401).send({
        message: "Invalid or expired session",
      });
    }

    const user = await usersCollection.findOne({
      _id: new ObjectId(session.userId),
    });

    if (!user) {
      return res.status(401).send({
        message: "User not found",
      });
    }

    req.user = user;

    next();
  } catch (error) {
    console.error("Verify Token Error:", error);

    return res.status(500).send({
      message: "Authentication failed",
    });
  }
};
// verifyAdmin
const verifyAdmin = (req, res, next) => {
  if (req.user?.role !== "admin") {
    return res.status(403).send({
      success: false,
      message: "Admin access required",
    });
  }

  next();
};
// verifyManager
const verifyManager = (req, res, next) => {
  if (req.user?.role !== "manager") {
    return res.status(403).send({
      success: false,
      message: "Manager access required",
    });
  }

  next();
};
// verifyCustomer
const verifyCustomer = (req, res, next) => {
  if (req.user?.role !== "customer") {
    return res.status(403).send({
      success: false,
      message: "Customer access required",
    });
  }

  next();
};
// all users
app.get("/all-users", async (req, res) => { 
  const result = await usersCollection.find().toArray();
  res.send(result)
})

// Activate / Deactivate Manager
app.patch("/admin-status/:id",verifyToken,verifyAdmin, async (req, res) => {
  const { id } = req.params;
  const { isActive } = req.body;

  const result = await usersCollection.updateOne(
    {
      _id: new ObjectId(id),
      role: "manager",
    },
    {
      $set: {
        isActive: isActive,
      },
    }
  );

  if (result.matchedCount === 0) {
    return res.send({
      success: false,
      message: "Manager not found",
    });
  }

  res.send({
    success: true,
    message: "Manager status updated successfully",
  });
});
// manager
// Add Product
app.post("/add-product",verifyToken,verifyManager, async (req, res) => {
  try {
    const data = req.body;
    const stockQuantity = Number(data.stockQuantity);

    if (!Number.isFinite(stockQuantity) || stockQuantity < 0) {
      return res.status(400).send({
        success: false,
        message: "Invalid stock quantity",
      });
    }

    const productData = {
      ...data,
      stockQuantity,
      soldQuantity: Number(data.soldQuantity) || 0,

      stockStatus:
        stockQuantity <= 0
          ? "Out of Stock"
          : stockQuantity <= 10
            ? "Low Stock"
            : "Available Stock",
    };

    const result = await productCollection.insertOne(productData);

    res.send({
      success: true,
      result,
    });
  } catch (error) {
    res.status(500).send({
      success: false,
      message: "Failed to add product",
    });
  }
});

// get product in shop page
app.get("/products", async (req, res) => {
  const result = await productCollection.find().toArray();
  res.send(result);
});

// product -details
app.get("/details-product/:id",verifyToken, async (req, res) => { 
  const { id } = req.params;
  const query = { _id: new ObjectId(id) };
  const result = await productCollection.findOne(query);
  res.send(result)
})

// Update data for manager's my store
app.patch("/update-product/:id",verifyToken,verifyManager, async (req, res) => {
  const { id } = req.params;
  const data = req.body;

  if (!ObjectId.isValid(id)) {
    return res.status(400).send({
      success: false,
      message: "Invalid Product ID",
    });
  }

  delete data._id;

  const updateData = { ...data };

  if (data.stockQuantity !== undefined) {
    const stockQuantity = Number(data.stockQuantity);

    if (!Number.isFinite(stockQuantity) || stockQuantity < 0) {
      return res.status(400).send({
        success: false,
        message: "Invalid Stock Quantity",
      });
    }

    updateData.stockQuantity = stockQuantity;

    updateData.stockStatus =
      stockQuantity <= 0
        ? "Out of Stock"
        : stockQuantity <= 10
          ? "Low Stock"
          : "Available Stock";
  }

  const result = await productCollection.updateOne(
    { _id: new ObjectId(id) },
    { $set: updateData }
  );

  if (result.matchedCount === 0) {
    return res.status(404).send({
      success: false,
      message: "Product not found",
    });
  }

  res.send({
    success: true,
    result,
  });
});
// delete data for manager's my store
app.delete("/delete-product/:id",verifyToken,async(req,res)=>{
  const { id } = req.params;
 
  const query = { _id: new ObjectId(id) };
  const result = await productCollection.deleteOne(query);
  res.send(result)
})
// manage orders by email
app.get("/manage-orders/:email",verifyToken,verifyManager, async (req, res) => { 
  const { email } = req.params;
  const result = await orderCollection.find({ managerEmail: email }).toArray();
  res.send(result)
})


// Get manager's own store
app.get(
  "/my-store/:email",
  verifyToken,
  verifyManager,
  async (req, res) => {
    try {
      const { email } = req.params;

      // Verify ownership
      if (req.user.email !== email) {
        return res.status(403).send({
          success: false,
          message: "You cannot access another manager's store",
        });
      }

      const result = await productCollection
        .find({ managerEmail: req.user.email })
        .toArray();

      res.status(200).send(result);
    } catch (error) {
      console.error("My Store Error:", error);

      res.status(500).send({
        success: false,
        message: "Failed to fetch store products",
      });
    }
  }
);
// manage order Status update
app.patch("/update-order/:id",verifyToken,verifyManager, async (req, res) => {
  const { id } = req.params;
  const { orderStatus } = req.body;

  const query = { _id: new ObjectId(id) };

  const result = await orderCollection.updateOne(query, {
    $set: { orderStatus },
  });

  if (result.matchedCount === 0) {
    return res.status(404).send({
      success: false,
      message: "Order Not Found",
    });
  }

  res.send({
    success: true,
    message: "Order Status Updated Successfully",
    result,
  });
});
 // customer
// cart post
app.post("/add-cart",verifyToken,verifyCustomer, async (req, res) => {
  const { productId, quantity, userEmail } = req.body;

  if (!ObjectId.isValid(productId) || !userEmail || !Number.isInteger(quantity) || quantity < 1) {
    return res.status(400).send({
      success: false,
      message: "Invalid cart information",
    });
  }

  const product = await productCollection.findOne({
    _id: new ObjectId(productId),
  });

  if (!product) {
    return res.status(404).send({
      success: false,
      message: "Product not found",
    });
  }

  if (product.stockQuantity < quantity) {
    return res.status(400).send({
      success: false,
      message: "Not enough stock available",
    });
  }

  const existingCart = await cartCollection.findOne({
    productId,
    userEmail,
  });

  const price = Number(product.discountedPrice || product.regularPrice);

  if (existingCart) {
    const newQuantity = existingCart.quantity + quantity;

    if (newQuantity > product.stockQuantity) {
      return res.status(400).send({
        success: false,
        message: `Only ${product.stockQuantity} items available`,
      });
    }

    const result = await cartCollection.updateOne(
      { _id: existingCart._id },
      {
        $set: {
          quantity: newQuantity,
          totalPrice: price * newQuantity,
        },
      }
    );

    return res.send(result);
  }

  const cartData = {
    userEmail,
    productId,
    productName: product.productName,
    image: product.image,
    category: product.category,
    storeName: product.storeName,
    managerEmail: product.managerEmail,
    price,
    quantity,
    totalPrice: price * quantity,
    createdAt: new Date(),
  };

  const result = await cartCollection.insertOne(cartData);

  res.send(result);
});

// get-cart-count
app.get("/cart-count/:email",verifyToken,verifyCustomer, async (req, res) => { 
  const { email } = req.params;
  const result = await cartCollection.find({ userEmail: email }).toArray();
  const totalQuantity = result.reduce((total, cart) => total + cart.quantity, 0);
  res.send({totalQuantity})
})
// Update Cart Quantity
app.patch("/update-cart/:id",verifyToken,verifyCustomer, async (req, res) => {
  const { id } = req.params;
  const { quantity } = req.body;

  if (!ObjectId.isValid(id) || !Number.isInteger(quantity) || quantity < 1) {
    return res.status(400).send({
      success: false,
      message: "Invalid quantity",
    });
  }

  const cart = await cartCollection.findOne({
    _id: new ObjectId(id),
  });

  if (!cart) {
    return res.status(404).send({
      success: false,
      message: "Cart product not found",
    });
  }

  const product = await productCollection.findOne({
    _id: new ObjectId(cart.productId),
  });

  if (!product) {
    return res.status(404).send({
      success: false,
      message: "Product not found",
    });
  }

  if (quantity > product.stockQuantity) {
    return res.status(400).send({
      success: false,
      message: `Only ${product.stockQuantity} items available`,
    });
  }

  const result = await cartCollection.updateOne(
    { _id: new ObjectId(id) },
    {
      $set: {
        quantity,
        totalPrice: cart.price * quantity,
      },
    }
  );

  res.send(result);
});
// Delete cart
app.delete("/delete-cart/:id",verifyToken,verifyCustomer, async (req, res) => {
  const { id } = req.params;

  
  const query = { _id: new ObjectId(id) };

  const result = await cartCollection.deleteOne(query);

  console.log("MongoDB delete result:", result);

  res.send(result);
});
// get-my cart
app.get("/my-cart", verifyToken,verifyCustomer, async (req, res) => {
  const userEmail = req.user.email;

  const result = await cartCollection.find({
    userEmail: userEmail,
  }).toArray();

  res.send(result);
});
//sslcommerz init

app.post("/init-payment",verifyToken,verifyCustomer, async (req, res) => {
  const {
    customerName,
    contactNumber,
    deliveryAddress,
    orderDate,
    customerEmail,
  
  } = req.body || {};

  if (
    !customerName ||
    !contactNumber ||
    !deliveryAddress ||
    !orderDate ||
    !customerEmail
  ) {
    return res.status(400).send({
      success: false,
      message: "Please provide all checkout information",
    });
  }

  // Get customer's cart
  const cart = await cartCollection
    .find({ userEmail: customerEmail })
    .toArray();

  if (cart.length === 0) {
    return res.status(400).send({
      success: false,
      message: "Your cart is empty",
    });
  }

  // Calculate actual total
  const totalPayment = cart.reduce((total, item) => {
    return total + Number(item.price) * Number(item.quantity);
  }, 0);

  if (!Number.isFinite(totalPayment) || totalPayment <= 0) {
    return res.status(400).send({
      success: false,
      message: "Invalid cart total",
    });
  }

  // Group cart by managerEmail and storeName
const groupedCart = {};

cart.forEach((item) => {
  if (!item.managerEmail) {
    return res.status(400).send({
      success: false,
      message: "Manager email not found",
    });
  }

  const key = `${item.managerEmail}_${item.storeName}`;

  if (!groupedCart[key]) {
    groupedCart[key] = [];
  }

  groupedCart[key].push(item);
});

// Payment group ID
const paymentGroupId = `PAY_${Date.now()}`;
const tran_id = paymentGroupId;

// Create pending orders
const orders = Object.values(groupedCart).map((items) => {
  const storeTotal = items.reduce((total, item) => {
    return total + Number(item.price) * Number(item.quantity);
  }, 0);

  return {
    orderNumber: `ORD_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 8)}`,

    paymentGroupId,

    customerEmail,
    customerName,
    contactNumber,
    deliveryAddress,

    storeName: items[0].storeName,
    managerEmail: items[0].managerEmail,

    orderDate,

    items: items.map((item) => ({
      productId: item.productId,
      productName: item.productName,
      image: item.image,
      price: Number(item.price),
      quantity: Number(item.quantity),
      totalPrice: Number(item.price) * Number(item.quantity),
    })),

    totalAmount: storeTotal,
    transactionId: paymentGroupId,
    paymentStatus: "Unpaid",
    paymentTime: null,
    orderStatus: "Pending",
    createdAt: new Date(),
  };
});

await orderCollection.insertMany(orders);

  // SSLCommerz initialization
  const data = {
    total_amount: totalPayment,
    currency: "BDT",
    tran_id,

   success_url: `${process.env.BACKEND_URL}/payment/success`,
fail_url: `${process.env.BACKEND_URL}/payment/fail`,
cancel_url: `${process.env.BACKEND_URL}/payment/cancel`,
ipn_url: `${process.env.BACKEND_URL}/payment/ipn`,

    shipping_method: "Courier",
    product_name: "GreenBasket Products",
    product_category: "Grocery",
    product_profile: "general",

    cus_name: customerName,
    cus_email: customerEmail,
    cus_add1: deliveryAddress,
    cus_city: "Chandpur",
    cus_state: "Chandpur",
    cus_postcode: "3600",
    cus_country: "Bangladesh",
    cus_phone: contactNumber,

    ship_name: customerName,
    ship_add1: deliveryAddress,
    ship_city: "Chandpur",
    ship_state: "Chandpur",
    ship_postcode: 3600,
    ship_country: "Bangladesh",
  };

  const isLive =
    process.env.SSLCOMMERZ_STORE_IS_LIVE === "true";

  const sslcz = new SSLCommerzPayment(
    process.env.SSLCOMMERZ_STORE_ID,
    process.env.SSLCOMMERZ_STORE_PASSWORD,
    isLive
  );

  const apiResponse = await sslcz.init(data);
  const GatewayPageURL = apiResponse.GatewayPageURL;

  if (!GatewayPageURL) {
    return res.status(400).send({
      success: false,
      message: "Payment URL not found",
    });
  }

  res.send({
    success: true,
    url: GatewayPageURL,
    totalPayment,
    paymentGroupId,
  });
});
// payment-success

app.post("/payment/success",async (req, res) => {
  const { tran_id, val_id } = req.body || {};

  if (!tran_id || !val_id) {
    return res.status(400).send("Payment information missing");
  }

  try {
    // SSLCommerz payment validation
    const isLive =
      process.env.SSLCOMMERZ_STORE_IS_LIVE === "true";

    const sslcz = new SSLCommerzPayment(
      process.env.SSLCOMMERZ_STORE_ID,
      process.env.SSLCOMMERZ_STORE_PASSWORD,
      isLive
    );

    const validation = await sslcz.validate({ val_id });

    if (
      validation.status !== "VALID" &&
      validation.status !== "VALIDATED"
    ) {
      return res.status(400).send("Payment validation failed");
    }

    // Check transaction ID
    if (String(validation.tran_id) !== String(tran_id)) {
      return res.status(400).send("Transaction ID mismatch");
    }

    // Find orders
    const orders = await orderCollection
      .find({ paymentGroupId: tran_id })
      .toArray();

    if (orders.length === 0) {
      return res.status(404).send("Order not found");
    }

    // Calculate total order amount
    const totalAmount = orders.reduce(
      (total, order) => total + Number(order.totalAmount),
      0
    );

    // Check payment amount and currency
    if (
      Number(validation.amount).toFixed(2) !==
        Number(totalAmount).toFixed(2) ||
      validation.currency !== "BDT"
    ) {
      return res.status(400).send("Payment amount mismatch");
    }

    const session = client.startSession();

    try {
      await session.withTransaction(async () => {
        // Get current orders
        const currentOrders = await orderCollection
          .find({ paymentGroupId: tran_id }, { session })
          .toArray();

        if (currentOrders.length === 0) {
          throw new Error("Order not found");
        }

        // Prevent duplicate stock deduction
        if (
          currentOrders.every(
            (order) => order.paymentStatus === "Paid"
          )
        ) {
          return;
        }

        if (
          currentOrders.some(
            (order) => order.paymentStatus === "Paid"
          )
        ) {
          throw new Error("Inconsistent payment status");
        }

        // Decrease stock and update stock status
        for (const order of currentOrders) {
          for (const item of order.items) {
            const productId = new ObjectId(item.productId);
            const quantity = Number(item.quantity);

            // Decrease stock and increase sold quantity
            const result = await productCollection.updateOne(
              {
                _id: productId,
                stockQuantity: { $gte: quantity },
              },
              {
                $inc: {
                  stockQuantity: -quantity,
                  soldQuantity: quantity,
                },
              },
              { session }
            );

            if (result.modifiedCount !== 1) {
              throw new Error(
                `Insufficient stock for ${item.productName}`
              );
            }

            // Get updated product
            const updatedProduct = await productCollection.findOne(
              { _id: productId },
              { session }
            );

            if (!updatedProduct) {
              throw new Error(
                `Product not found: ${item.productName}`
              );
            }
// Update stock status
await productCollection.updateOne(
  { _id: productId },
  {
    $set: {
      stockStatus:
        updatedProduct.stockQuantity <= 0
          ? "Out of Stock"
          : updatedProduct.stockQuantity <= 10
            ? "Low Stock"
            : "Available Stock",
    },
  },
  { session }
);
         
          }
        }

        // Update all orders as Paid
        await orderCollection.updateMany(
          { paymentGroupId: tran_id },
          {
            $set: {
              transactionId: tran_id,
              paymentStatus: "Paid",
              paymentResult: "Success",
              paymentTime: new Date(),
            },
          },
          { session }
        );
      });

      // Delete customer's cart after successful transaction
      await cartCollection.deleteMany({
        userEmail: orders[0].customerEmail,
      });

      // Redirect to frontend success page
      return res.redirect(
        `${process.env.FRONTEND_URL}/payment/success`
      );

    } finally {
      await session.endSession();
    }

  } catch (error) {
    console.log("Payment success error:", error.message);

    return res.status(400).send({
      success: false,
      message: error.message,
    });
  }
});

  // PAYMENT FAIL
app.post("/payment/fail", async (req, res) => {
  const { tran_id } = req.body || {};

  if (!tran_id) {
    return res.status(400).send("Transaction ID missing");
  }

  await orderCollection.updateMany(
    {
      paymentGroupId: tran_id,
      paymentStatus: { $ne: "Paid" },
    },
    {
      $set: {
        transactionId: tran_id,
        paymentStatus: "Unpaid",
        paymentResult: "Failed",
      },
    }
  );

res.redirect(`${process.env.FRONTEND_URL}/payment/fail`);
});
  // PAYMENT CANCEL
app.post("/payment/cancel", async (req, res) => {
  const { tran_id } = req.body || {};

  if (!tran_id) {
    return res.status(400).send("Transaction ID missing");
  }

  await orderCollection.updateMany(
    {
      paymentGroupId: tran_id,
      paymentStatus: { $ne: "Paid" },
    },
    {
      $set: {
        transactionId: tran_id,
        paymentStatus: "Unpaid",
        paymentResult: "Cancelled",
      },
    }
  );

 res.redirect(`${process.env.FRONTEND_URL}/payment/cancel`);
});
// get all orders
app.get("/all-orders",verifyToken,verifyAdmin, async (req, res) => {
  const result = await orderCollection.find().toArray();
  res.send(result);
})
// get my -order
app.get("/my-orders/:email", async (req, res) => {
  const { email } = req.params;
  const result = await orderCollection.find({customerEmail:email}).toArray();
  res.send(result);
})
// delete-my-order
app.delete("/my-order/:id", async (req, res) => {
  const { id } = req.params;
  const query = { _id: new ObjectId(id) };
  const result = await orderCollection.deleteOne(query);
  res.send(result)
}

)
// AI Grocery Assistant API
app.post("/ai-assistant", async (req, res) => {
  const { message } = req.body;

  // Validate message
  if (!message || typeof message !== "string" || !message.trim()) {
    return res.status(400).send({
      success: false,
      message: "Please enter a message!",
    });
  }

  // Get available products from MongoDB
  const products = await productCollection
    .find({ stockQuantity: { $gt: 0 } })
    .limit(50)
    .toArray();

  // Prepare product information
  const productList = products.map((product) => ({
    id: product._id.toString(),
    name: product.productName,
    category: product.category,
    price: product.discountedPrice || product.regularPrice,
    stock: product.stockQuantity,
    store: product.storeName,
  }));

  // Send message to Gemini AI
const response = await ai.models.generateContent({
  model: "gemini-3.5-flash-lite",
  contents: `
    You are GreenBasket's AI Grocery Shopping Assistant.

    YOUR RESPONSIBILITIES:

    1. Answer grocery-related questions.
    2. Recommend grocery products based on customer budgets.
    3. Suggest alternative products when an item is unavailable.
    4. Create weekly grocery shopping lists.
    5. Suggest grocery items for different meals and recipes.
    6. Explain product units, measurements and quantities.
    7. Provide general grocery shopping tips.
    8. Recommend relevant products from the available catalogue.

    PRODUCT RULES:

    - Recommend products only from the provided catalogue.
    - Never invent product names, prices, stock or store names.
    - Only recommend products that are in stock.
    - Respect the customer's budget.
    - If a requested product is unavailable, suggest available alternatives.
    - Clearly mention product prices and quantities when recommending products.
        BUDGET AND CALCULATION RULES:

    - Always calculate the total price accurately.
    - Never make mathematical mistakes.
    - Show the correct total cost.
    - Ensure the total cost does not exceed the customer's budget.
    - Suggest a balanced combination of vegetables, snacks,
      and grocery products.
    - Never invent product units or quantities.
    - If product unit information is missing, do not invent it.
    - Never recommend products more than their available stock.
    - Avoid recommending the same product multiple times.

    LANGUAGE RULES:

    - Reply in the same language as the customer.
    - Support both Bangla and English.
    - Keep answers friendly, clear and easy to understand.

    TOPIC RESTRICTION:

    If the customer asks something unrelated to grocery shopping,
    politely explain that you are GreenBasket's Grocery Assistant
    and can help with grocery-related questions.

    AVAILABLE PRODUCT CATALOGUE:
    ${JSON.stringify(productList)}

    CUSTOMER QUESTION:
    ${message}
  `,
});
  res.send({
    success: true,
    reply: response.text,
  });
});

// Local server
app.listen(port, () => {
  console.log(`Example app listening on port ${port}`);
});

// Export Express app for Vercel
export default app;
