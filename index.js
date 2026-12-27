
import express from 'express';
import cors from "cors";
import "dotenv/config";
import { MongoClient, ObjectId } from 'mongodb';

const app = express();
const port = process.env.PORT || 5000;

// middleware
app.use(express.json());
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
const cartCollection=database.collection("carts")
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
// customer
// cart post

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
// Local server
app.listen(port, () => {
  console.log(`Example app listening on port ${port}`);
});

// Export Express app for Vercel
export default app;
