
import express from 'express';
import cors from "cors";
import "dotenv/config";
import { MongoClient, ObjectId } from 'mongodb';
import SSLCommerzPayment from "sslcommerz-lts";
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
const productCollection = database.collection("products");
const cartCollection = database.collection("carts")
const orderCollection=database.collection("orders")
// home route
app.get('/', (req, res) => {
  res.send('Hello World!');
});
// manager
// add product
app.post("/add-product", async (req, res) => {
  const data = req.body;
  const result = await productCollection.insertOne(data);
  res.send(result);
});

// get product
app.get("/products", async (req, res) => {
  const result = await productCollection.find().toArray();
  res.send(result);
});
// email by manager

app.get("/product/:email", async (req, res) => { 
  const { email } = req.params;
  const result = await productCollection.find({ managerEmail: email }).toArray();
  res.send(result)

})
// product -details
app.get("/details-product/:id", async (req, res) => { 
  const { id } = req.params;
  const query = { _id: new ObjectId(id) };
  const result = await productCollection.findOne(query);
  res.send(result)
})
// update data for manager's my store
app.patch("/update-product/:id", async (req, res) => {
  const { id } = req.params;
  const data = req.body;

  delete data._id;

  const query = { _id: new ObjectId(id) };

  const result = await productCollection.updateOne(
    query,
    { $set: data }
  );

  res.send(result);
});
// delete data for manager's my store
app.delete("/delete-product/:id",async(req,res)=>{
  const { id } = req.params;
 
  const query = { _id: new ObjectId(id) };
  const result = await productCollection.deleteOne(query);
  res.send(result)
})
// manage orders by email
app.get("/manage-orders/:email", async (req, res) => { 
  const { email } = req.params;
  const result = await orderCollection.find({ managerEmail: email }).toArray();
  res.send(result)
})
// manage order Status update
app.patch("/update-order/:id", async (req, res) => {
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
app.post("/add-cart", async (req, res) => {
  const { productId, quantity, userEmail } = req.body;

  // find product
  const query = { _id: new ObjectId(productId) };
  const product = await productCollection.findOne(query);

  // product not found
  if (!product) {
    return res.send({ message: "Product not found" });
  }

  // find existing cart
  const existingCart = await cartCollection.findOne({
    productId: productId,
    userEmail: userEmail,
  });

  const price = Number(
    product.discountedPrice || product.regularPrice
  );

  // if product already exists
  if (existingCart) {
    const newQuantity = existingCart.quantity + quantity;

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

  // if product does not exist
  const cartData = {
    userEmail,
    productId,
    productName: product.productName,
    image: product.image,
    category: product.category,
    storeName: product.storeName,
    managerEmail:product.managerEmail,
    price,
    quantity,
    totalPrice: price * quantity,
    createdAt: new Date(),
  };

  const result = await cartCollection.insertOne(cartData);

  res.send(result);
});

// get-cart-count
app.get("/cart-count/:email", async (req, res) => { 
  const { email } = req.params;
  const result = await cartCollection.find({ userEmail: email }).toArray();
  const totalQuantity = result.reduce((total, cart) => total + cart.quantity, 0);
  res.send({totalQuantity})
})
// Update Cart Quantity
app.patch("/update-cart/:id", async (req, res) => {
  const { id } = req.params;
  const { quantity } = req.body;

  const cart = await cartCollection.findOne({
    _id: new ObjectId(id),
  });

  if (!cart) {
    return res.status(404).send({
      message: "Cart product not found",
    });
  }

  const result = await cartCollection.updateOne(
    { _id: new ObjectId(id) },
    {
      $set: {
        quantity: quantity,
        totalPrice: cart.price * quantity,
      },
    }
  );

  res.send(result);
});
// Delete cart
app.delete("/delete-cart/:id", async (req, res) => {
  const { id } = req.params;

  
  const query = { _id: new ObjectId(id) };

  const result = await cartCollection.deleteOne(query);

  console.log("MongoDB delete result:", result);

  res.send(result);
});
// get-my cart
app.get("/my-cart", async (req, res) => { 
  const result = await cartCollection.find().toArray();
  res.send(result)
})
//sslcommerz init

app.post("/init-payment", async (req, res) => {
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

    success_url: "http://localhost:5000/payment/success",
    fail_url: "http://localhost:5000/payment/fail",
    cancel_url: "http://localhost:5000/payment/cancel",
    ipn_url: "http://localhost:5000/payment/ipn",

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

app.post("/payment/success", async (req, res) => {
  const { tran_id, val_id } = req.body || {};

  if (!tran_id || !val_id) {
    return res.status(400).send("Payment information missing");
  }

  const isLive =
    process.env.SSLCOMMERZ_STORE_IS_LIVE === "true";

  const sslcz = new SSLCommerzPayment(
    process.env.SSLCOMMERZ_STORE_ID,
    process.env.SSLCOMMERZ_STORE_PASSWORD,
    isLive
  );

  // Validate payment
  const validation = await sslcz.validate({
    val_id,
  });

  console.log("Payment Validation:", validation);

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

  // Calculate total amount
  const totalAmount = orders.reduce(
    (total, order) => total + Number(order.totalAmount),
    0
  );

  // Check amount and currency
  if (
    Number(validation.amount).toFixed(2) !==
      Number(totalAmount).toFixed(2) ||
    validation.currency !== "BDT"
  ) {
    return res.status(400).send("Payment amount mismatch");
  }

  // Update order payment status
  await orderCollection.updateMany(
    {
      paymentGroupId: tran_id,
      paymentStatus: { $ne: "Paid" },
    },
    {
      $set: {
        transactionId: tran_id,
        paymentStatus: "Paid",
        paymentResult: "Success",
        paymentTime: new Date(),
      },
    }
  );

  // Clear customer's cart
await cartCollection.deleteMany({
  userEmail: orders[0].customerEmail,
});

// Redirect to frontend success page
res.redirect(`${process.env.FRONTEND_URL}/payment/success`);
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
app.get("/all-orders", async (req, res) => {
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
// Local server
app.listen(port, () => {
  console.log(`Example app listening on port ${port}`);
});

// Export Express app for Vercel
export default app;
