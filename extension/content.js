// // console.log("AI Meeting Assistant Loaded");


// // let lastCaption = "";


// // function readCaptions(){

// //     const captions =
// //     document.querySelectorAll('[jsname="tgaKEf"]');


// //     captions.forEach((caption)=>{

// //         let text = caption.innerText;


// //         if(text && text !== lastCaption){

// //             lastCaption = text;


// //             console.log(
// //                 "Caption:",
// //                 text
// //             );


// //             sendTranscript(text);

// //         }

// //     });

// // }


// // function sendTranscript(text){


// // fetch("http://localhost:8000/add_transcript",
// // {
// //     method:"POST",

// //     headers:{
// //         "Content-Type":"application/json"
// //     },

// //     body:JSON.stringify({

// //         text:text

// //     })

// // })

// // .then(res=>res.json())

// // .then(data=>{

// // console.log(
// // "Transcript sent:",
// // data
// // );

// // })

// // .catch(err=>{

// // console.error(err);

// // });


// // }


// // setInterval(
// // readCaptions,
// // 2000
// // );


// console.log("AI Meeting Assistant Loaded");


// let lastMessage = "";


// function readChatMessages(){

//     const messages =
//     document.querySelectorAll(
//         '[data-message-text]'
//     );


//     messages.forEach((msg)=>{

//         const text = msg.innerText;


//         if(
//             text &&
//             text !== lastMessage &&
//             text.includes("?")
//         ){

//             lastMessage = text;

//             console.log(
//                 "Question detected:",
//                 text
//             );


//             askAI(text);

//         }

//     });

// }



// async function askAI(question){


//     const formData =
//     new FormData();


//     formData.append(
//         "question",
//         question
//     );


//     const response =
//     await fetch(
//         "http://localhost:8000/ask",
//         {
//             method:"POST",
//             body:formData
//         }
//     );


//     const data =
//     await response.json();


//     console.log(
//         "AI Answer:",
//         data.answer
//     );


//     sendMessage(
//         "AI Assistant: " + data.answer
//     );

// }



// function sendMessage(message){

//     console.log(
//         "Sending:",
//         message
//     );

// }


// setInterval(
//     readChatMessages,
//     2000
// );








console.log("AI Meeting Assistant Loaded");


let box = document.createElement("div");

box.style.position = "fixed";
box.style.bottom = "20px";
box.style.right = "20px";
box.style.width = "350px";
box.style.height = "200px";
box.style.background = "white";
box.style.border = "2px solid black";
box.style.zIndex = "999999";
box.style.padding = "10px";
box.style.overflow = "auto";
box.style.fontSize = "14px";

box.innerHTML = `
<b>AI Meeting Assistant Debug</b>
<br>
Waiting for chat...
`;

document.body.appendChild(box);



setInterval(()=>{

    let pageText = document.body.innerText;


    if(pageText.includes("?")){


        box.innerHTML +=
        "<br><br>Possible Question:<br>" +
        pageText.substring(
            pageText.indexOf("?") - 100,
            pageText.indexOf("?") + 50
        );


    }


},3000);